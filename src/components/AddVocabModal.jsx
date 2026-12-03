import { Filter, Play, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { extractUniqueWords, sanitizeVocabItems } from '../lib/vocabUtils';
import { convertVocabWithAI } from '../services/aiService';

function formatDefaultSetTitle() {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  return `Bộ từ ${day}/${month}/${year}`;
}

const VocabPreviewRow = memo(function VocabPreviewRow({
  item,
  onChangeField,
  onRemove,
}) {
  return (
    <div className="vocab-edit-row">
      <input
        type="text"
        className="input-emoji"
        value={item.emoji || ''}
        onChange={(e) => onChangeField(item._uid, 'emoji', e.target.value)}
        aria-label="Emoji"
        title="Emoji"
      />
      <input
        type="text"
        className="input-en"
        value={item.en_word || ''}
        onChange={(e) => onChangeField(item._uid, 'en_word', e.target.value)}
        placeholder="Từ tiếng Anh"
      />
      <input
        type="text"
        className="input-vi"
        value={item.vi_meaning || ''}
        onChange={(e) => onChangeField(item._uid, 'vi_meaning', e.target.value)}
        placeholder="Nghĩa tiếng Việt"
      />
      <button
        type="button"
        className="btn-icon-danger"
        onClick={() => onRemove(item._uid)}
        aria-label="Xóa dòng"
        title="Xóa dòng"
      >
        <Trash2 size={16} />
      </button>
    </div>
  );
});

export default function AddVocabModal({
  isSaving,
  onSaveAndStart,
  onClose,
}) {
  const [title, setTitle] = useState('');
  const [rawInput, setRawInput] = useState('');
  const [previewItems, setPreviewItems] = useState([]);
  const [isConverting, setIsConverting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const rowSeqRef = useRef(0);

  const assignRowUid = useCallback((item) => {
    if (item._uid) return item;
    rowSeqRef.current += 1;
    return { ...item, _uid: `row-${rowSeqRef.current}` };
  }, []);

  const defaultTitle = formatDefaultSetTitle();

  const detectedWords = useMemo(() => extractUniqueWords(rawInput), [rawInput]);

  const cleanValidItems = useMemo(
    () => sanitizeVocabItems(previewItems, { requireMeaning: true }),
    [previewItems]
  );

  const validCount = cleanValidItems.length;

  async function handleConvertWithAI() {
    setErrorMessage('');
    setStatusMessage('');
    setIsConverting(true);
    try {
      const items = await convertVocabWithAI(rawInput);
      const cleaned = sanitizeVocabItems(items).map(assignRowUid);
      setPreviewItems(cleaned);
      setStatusMessage(
        `Đã chuyển đổi và làm sạch ${cleaned.length} từ vựng. Kiểm tra nhanh bên dưới rồi bấm "Lưu bộ từ & Bắt đầu luyện".`
      );
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setIsConverting(false);
    }
  }

  const handleAddManualRow = useCallback(() => {
    setErrorMessage('');
    setPreviewItems((prev) => [
      ...prev,
      assignRowUid({ en_word: '', vi_meaning: '', emoji: '📘', part_of_speech: null }),
    ]);
  }, [assignRowUid]);

  const handleChangeField = useCallback((uid, field, value) => {
    setPreviewItems((prev) =>
      prev.map((item) => (item._uid === uid ? { ...item, [field]: value } : item))
    );
  }, []);

  const handleRemoveItem = useCallback((uid) => {
    setPreviewItems((prev) => prev.filter((item) => item._uid !== uid));
  }, []);

  const handleCleanPreview = useCallback(() => {
    setErrorMessage('');
    const cleaned = sanitizeVocabItems(previewItems).map(assignRowUid);
    const removedCount = previewItems.length - cleaned.length;
    setPreviewItems(cleaned);
    if (removedCount > 0) {
      setStatusMessage(`Đã lọc bỏ ${removedCount} dòng trống, rác hoặc trùng lặp.`);
    } else {
      setStatusMessage('Danh sách xem trước đã sạch và không có từ trùng.');
    }
  }, [previewItems, assignRowUid]);

  async function handleSubmitSet() {
    setErrorMessage('');
    const preparedItems = sanitizeVocabItems(previewItems, { requireMeaning: true });
    if (preparedItems.length === 0) {
      setErrorMessage('Cần ít nhất 1 từ hợp lệ có đủ tiếng Anh và nghĩa tiếng Việt.');
      return;
    }

    try {
      await onSaveAndStart({
        title: title.trim() || defaultTitle,
        items: preparedItems,
      });
    } catch (error) {
      setErrorMessage(error.message);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Tạo bộ từ vựng mới"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2>Tạo bộ từ vựng mới</h2>
            <p className="panel-subtitle">
              Tự động lọc dòng trống, ký tự rác và từ trùng trước khi xem trước hoặc lưu theo lô.
            </p>
          </div>
          <button
            type="button"
            className="btn-icon-close"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {errorMessage && <div className="alert alert-error">{errorMessage}</div>}
          {statusMessage && <div className="alert alert-success">{statusMessage}</div>}

          <section className="modal-section">
            <h3>1. Nhập từ vựng</h3>
            <div className="setup-inputs">
              <label className="field">
                <span>Tên bộ từ (tùy chọn)</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`Mặc định: ${defaultTitle}`}
                />
              </label>

              <label className="field">
                <span>Danh sách từ tiếng Anh (dấu phẩy hoặc xuống dòng)</span>
                <textarea
                  rows={3}
                  value={rawInput}
                  onChange={(e) => setRawInput(e.target.value)}
                  placeholder={'Ví dụ: apple, banana, mother, father\nhoặc mỗi từ một dòng...'}
                />
              </label>

              {rawInput.trim() && (
                <div className="input-detect-hint">
                  Nhận diện nhanh: <strong>{detectedWords.length}</strong> từ hợp lệ duy nhất (đã lọc khoảng trắng, rác &amp; trùng).
                </div>
              )}

              <div className="action-row">
                <button
                  type="button"
                  className="btn btn-ai"
                  onClick={handleConvertWithAI}
                  disabled={isConverting || detectedWords.length === 0}
                >
                  <Sparkles size={18} />
                  {isConverting
                    ? `Đang chuyển đổi ${detectedWords.length} từ...`
                    : 'Chuyển đổi bằng AI'}
                </button>

                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={handleAddManualRow}
                >
                  <Plus size={18} />
                  + Thêm từ thủ công
                </button>
              </div>
            </div>
          </section>

          <section className="modal-section">
            <div className="list-section-header">
              <div>
                <h3>2. Xem trước &amp; chỉnh sửa ({validCount}/{previewItems.length})</h3>
                <p className="panel-subtitle">
                  Kiểm tra nhanh emoji, từ tiếng Anh và nghĩa tiếng Việt trước khi lưu cả bộ.
                </p>
              </div>
              {previewItems.length > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleCleanPreview}
                >
                  <Filter size={15} />
                  Lọc trùng &amp; rác
                </button>
              )}
            </div>

            {previewItems.length === 0 ? (
              <div className="empty-list-box">
                <p>
                  Chưa có từ xem trước. Dán danh sách ở trên rồi bấm &quot;Chuyển đổi bằng AI&quot; hoặc &quot;+ Thêm từ thủ công&quot;.
                </p>
              </div>
            ) : (
              <div className="vocab-edit-list">
                {previewItems.map((item) => (
                  <VocabPreviewRow
                    key={item._uid}
                    item={item}
                    onChangeField={handleChangeField}
                    onRemove={handleRemoveItem}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Hủy
          </button>
          <button
            type="button"
            className="btn btn-primary btn-start-game"
            disabled={isSaving || validCount === 0}
            onClick={handleSubmitSet}
          >
            <Play size={18} />
            {isSaving ? `Đang lưu ${validCount} từ...` : 'Lưu bộ từ & Bắt đầu luyện'}
          </button>
        </div>
      </div>
    </div>
  );
}
