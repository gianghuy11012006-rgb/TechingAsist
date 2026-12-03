import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { chunkArray, sanitizeVocabItems } from '../lib/vocabUtils';

const VOCAB_INSERT_BATCH_SIZE = 25;
const ITEM_SELECT_COLUMNS =
  'id, set_id, en_word, vi_meaning, emoji, part_of_speech, sort_order, created_at';
const SET_SELECT_COLUMNS = 'id, title, topic, study_date, is_active, created_at';

function assertSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Chưa cấu hình VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY trong file .env.'
    );
  }
}

export async function getVocabItemsBySetId(setId) {
  assertSupabase();
  const { data, error } = await supabase
    .from('vocab_items')
    .select(ITEM_SELECT_COLUMNS)
    .eq('set_id', setId)
    .order('sort_order', { ascending: true });

  if (error) {
    throw new Error(`Không thể tải danh sách từ vựng: ${error.message}`);
  }

  return data ?? [];
}

export async function getActiveVocabSet() {
  assertSupabase();

  let { data: activeSet, error: activeError } = await supabase
    .from('vocab_sets')
    .select(SET_SELECT_COLUMNS)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (activeError) {
    throw new Error(`Không thể tải bộ từ đang chạy: ${activeError.message}`);
  }

  if (!activeSet) {
    const { data: latestSet, error: latestError } = await supabase
      .from('vocab_sets')
      .select(SET_SELECT_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestError) {
      throw new Error(`Không thể tải bộ từ mới nhất: ${latestError.message}`);
    }

    activeSet = latestSet;
  }

  if (!activeSet) {
    return { set: null, items: [] };
  }

  const items = await getVocabItemsBySetId(activeSet.id);
  return { set: activeSet, items };
}

export async function getVocabSets() {
  assertSupabase();

  const { data, error } = await supabase
    .from('vocab_sets')
    .select('id, title, topic, study_date, is_active, created_at, vocab_items(count)')
    .order('study_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Không thể tải lịch sử bộ từ: ${error.message}`);
  }

  return (data ?? []).map((set) => ({
    id: set.id,
    title: set.title,
    topic: set.topic,
    study_date: set.study_date,
    is_active: set.is_active,
    created_at: set.created_at,
    item_count: set.vocab_items?.[0]?.count ?? 0,
  }));
}

function isTransientNetworkError(error) {
  const msg = String(error?.message || '').toLowerCase();
  return (
    msg.includes('load failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('timeout')
  );
}

async function insertVocabBatchWithRetry(batchRows) {
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data, error } = await supabase
      .from('vocab_items')
      .insert(batchRows)
      .select(ITEM_SELECT_COLUMNS);

    if (!error) {
      return data ?? [];
    }

    lastError = error;
    if (attempt === 0 && isTransientNetworkError(error)) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      continue;
    }
    break;
  }

  throw lastError;
}

export async function createAndActivateVocabSet({ title, topic, studyDate, items }) {
  assertSupabase();

  const cleanTitle = String(title || '').trim();
  const cleanTopic = topic?.trim() || null;
  const normalizedItems = sanitizeVocabItems(items, { requireMeaning: true });

  if (!cleanTitle) {
    throw new Error('Vui lòng nhập tên bộ từ vựng.');
  }

  if (normalizedItems.length === 0) {
    throw new Error('Bộ từ cần ít nhất 1 từ hợp lệ có cả tiếng Anh và nghĩa tiếng Việt.');
  }

  const { data: createdSet, error: setError } = await supabase
    .from('vocab_sets')
    .insert({
      title: cleanTitle,
      topic: cleanTopic,
      study_date: studyDate || new Date().toISOString().slice(0, 10),
      is_active: false,
    })
    .select(SET_SELECT_COLUMNS)
    .single();

  if (setError) {
    throw new Error(`Không thể lưu bộ từ: ${setError.message}`);
  }

  const rowsToInsert = normalizedItems.map((item, index) => ({
    set_id: createdSet.id,
    en_word: item.en_word,
    vi_meaning: item.vi_meaning,
    emoji: item.emoji,
    part_of_speech: item.part_of_speech,
    sort_order: index,
  }));

  const batches = chunkArray(rowsToInsert, VOCAB_INSERT_BATCH_SIZE);
  const insertedItems = [];

  for (let i = 0; i < batches.length; i += 1) {
    try {
      const batchInserted = await insertVocabBatchWithRetry(batches[i]);
      insertedItems.push(...batchInserted);
    } catch (itemsError) {
      try {
        await supabase.from('vocab_sets').delete().eq('id', createdSet.id);
      } catch {
      }
      throw new Error(
        `Không thể lưu danh sách từ vựng (lô ${i + 1}/${batches.length}): ${itemsError.message}`
      );
    }
  }

  const { error: rpcError } = await supabase.rpc('set_active_vocab_set', {
    target_set_id: createdSet.id,
  });

  if (rpcError) {
    throw new Error(`Đã lưu bộ từ nhưng không kích hoạt được: ${rpcError.message}`);
  }

  return {
    set: { ...createdSet, is_active: true },
    items: insertedItems,
  };
}

export async function activateVocabSet(setId, existingSet = null) {
  assertSupabase();

  const [rpcResult, itemsResult, setResult] = await Promise.all([
    supabase.rpc('set_active_vocab_set', { target_set_id: setId }),
    supabase
      .from('vocab_items')
      .select(ITEM_SELECT_COLUMNS)
      .eq('set_id', setId)
      .order('sort_order', { ascending: true }),
    existingSet
      ? Promise.resolve({ data: existingSet, error: null })
      : supabase
          .from('vocab_sets')
          .select(SET_SELECT_COLUMNS)
          .eq('id', setId)
          .single(),
  ]);

  if (rpcResult.error) {
    throw new Error(`Không thể kích hoạt bộ từ: ${rpcResult.error.message}`);
  }

  if (setResult.error) {
    throw new Error(`Không thể tải thông tin bộ từ vừa chọn: ${setResult.error.message}`);
  }

  if (itemsResult.error) {
    throw new Error(`Không thể tải danh sách từ vựng: ${itemsResult.error.message}`);
  }

  return {
    set: { ...setResult.data, is_active: true },
    items: itemsResult.data ?? [],
  };
}
