import { useCallback, useEffect, useState } from 'react';
import AddVocabModal from './components/AddVocabModal';
import BlockBlastGame from './components/BlockBlastGame';
import { shuffleArray } from './lib/shuffle';
import {
  activateVocabSet,
  createAndActivateVocabSet,
  getVocabSets,
} from './services/vocabService';

function getTodayIsoDate() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export default function App() {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [activeSet, setActiveSet] = useState(null);
  const [savedSets, setSavedSets] = useState([]);
  const [isLoadingSets, setIsLoadingSets] = useState(true);
  const [setsError, setSetsError] = useState('');
  const [practiceItems, setPracticeItems] = useState([]);
  const [shuffledItems, setShuffledItems] = useState([]);
  const [gameKey, setGameKey] = useState(0);
  const [isSavingSet, setIsSavingSet] = useState(false);

  const loadSavedSets = useCallback(async () => {
    setIsLoadingSets(true);
    setSetsError('');
    try {
      const setsList = await getVocabSets();
      setSavedSets(setsList);
    } catch (error) {
      setSetsError(error.message || 'Không thể tải danh sách bộ từ.');
    } finally {
      setIsLoadingSets(false);
    }
  }, []);

  useEffect(() => {
    loadSavedSets();
  }, [loadSavedSets]);

  const handleSelectSavedSet = useCallback(
    async (setId) => {
      const existingSet = savedSets.find((set) => set.id === setId) || null;
      const result = await activateVocabSet(setId, existingSet);
      const nextItems = shuffleArray(result.items);

      setActiveSet(result.set);
      setPracticeItems(result.items);
      setShuffledItems(nextItems);
      setGameKey((prev) => prev + 1);
      setSavedSets((prev) =>
        prev.map((set) =>
          set.id === setId
            ? {
                ...set,
                ...result.set,
                is_active: true,
                item_count: result.items.length,
              }
            : { ...set, is_active: false }
        )
      );
    },
    [savedSets]
  );

  const handleSaveAndStart = useCallback(async ({ title, items }) => {
    setIsSavingSet(true);
    try {
      const result = await createAndActivateVocabSet({
        title,
        topic: null,
        studyDate: getTodayIsoDate(),
        items,
      });
      const nextItems = shuffleArray(result.items);
      const savedEntry = {
        ...result.set,
        is_active: true,
        item_count: result.items.length,
      };

      setActiveSet(result.set);
      setPracticeItems(result.items);
      setShuffledItems(nextItems);
      setGameKey((prev) => prev + 1);
      setIsAddModalOpen(false);
      setSetsError('');
      setSavedSets((prev) => [
        savedEntry,
        ...prev
          .filter((set) => set.id !== savedEntry.id)
          .map((set) => ({ ...set, is_active: false })),
      ]);
    } finally {
      setIsSavingSet(false);
    }
  }, []);

  const handleSwitchToFreePlay = useCallback(() => {
    setActiveSet(null);
    setPracticeItems([]);
    setShuffledItems([]);
    setGameKey((prev) => prev + 1);
  }, []);

  const handleNewGame = useCallback(() => {
    if (practiceItems.length > 0) {
      setShuffledItems(shuffleArray(practiceItems));
    }
    setGameKey((prev) => prev + 1);
  }, [practiceItems]);

  return (
    <div className="app-container">
      <main className="app-main">
        <BlockBlastGame
          key={gameKey}
          vocabSet={activeSet}
          items={shuffledItems}
          savedSets={savedSets}
          isLoadingSets={isLoadingSets}
          setsError={setsError}
          onRetryLoadSets={loadSavedSets}
          onSelectSavedSet={handleSelectSavedSet}
          onNewGame={handleNewGame}
          onOpenVocabModal={() => setIsAddModalOpen(true)}
          onSwitchToFreePlay={handleSwitchToFreePlay}
        />
      </main>

      {isAddModalOpen && (
        <AddVocabModal
          isSaving={isSavingSet}
          onSaveAndStart={handleSaveAndStart}
          onClose={() => setIsAddModalOpen(false)}
        />
      )}
    </div>
  );
}
