import React, { useEffect, useState } from 'react';
import { BookOpen, Plus, Trash2, Upload } from 'lucide-react';
import type { ChatDetail, Lorebook } from '../../types';
import { api } from '../../api';

interface LorebooksTabProps {
  detail: ChatDetail;
  onRefresh: () => void;
}

export const LorebooksTab: React.FC<LorebooksTabProps> = ({ detail, onRefresh }) => {
  const { chat, attachedLorebookIds, triggeredLoreEntries } = detail;
  const [books, setBooks] = useState<Lorebook[]>([]);
  const [expandedBook, setExpandedBook] = useState<string | null>(null);
  const [newBookName, setNewBookName] = useState('');
  const [newEntryKeys, setNewEntryKeys] = useState('');
  const [newEntryComment, setNewEntryComment] = useState('');
  const [newEntryContent, setNewEntryContent] = useState('');

  const loadBooks = async () => {
    setBooks(await api.getLorebooks());
  };

  useEffect(() => {
    void loadBooks();
  }, []);

  const toggleBookAttach = async (bookId: string) => {
    const next = attachedLorebookIds.includes(bookId)
      ? attachedLorebookIds.filter((id) => id !== bookId)
      : [...attachedLorebookIds, bookId];
    await api.updateChat(chat.id, { lorebookIds: next });
    onRefresh();
  };

  const handleCreateBook = async () => {
    if (!newBookName.trim()) return;
    await api.createLorebook({ name: newBookName.trim() });
    setNewBookName('');
    await loadBooks();
  };

  const handleImportLore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const created = await api.importLorebookFile(file);
    await loadBooks();
    await api.updateChat(chat.id, { lorebookIds: [...attachedLorebookIds, created.id] });
    onRefresh();
  };

  const handleAddEntry = async (bookId: string) => {
    if (!newEntryContent.trim()) return;
    await api.createLoreEntry(bookId, {
      comment: newEntryComment.trim() || 'Lore Entry',
      keys: newEntryKeys
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
      content: newEntryContent.trim(),
    });
    setNewEntryKeys('');
    setNewEntryComment('');
    setNewEntryContent('');
    await loadBooks();
    onRefresh();
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Currently Triggered */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
          Triggered in Active Scene ({triggeredLoreEntries.length})
        </div>
        {triggeredLoreEntries.length === 0 ? (
          <div className="mt-1.5 text-[11px] text-white/45">
            No lore entries triggered yet based on recent messages.
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {triggeredLoreEntries.map((t) => (
              <span
                key={t.id}
                className="rounded-lg border accent-border accent-bg-soft px-2 py-1 text-[11px] text-white"
              >
                {t.comment} <span className="text-white/50">({t.lorebookName})</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Create / Import */}
      <div className="flex gap-2">
        <input
          value={newBookName}
          onChange={(e) => setNewBookName(e.target.value)}
          placeholder="New lorebook name..."
          className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white outline-none"
        />
        <button
          onClick={handleCreateBook}
          className="flex items-center gap-1 rounded-xl border accent-border accent-bg-soft px-3 py-2 text-white"
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
        <label className="flex cursor-pointer items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-white/80 hover:bg-white/15">
          <Upload className="h-3.5 w-3.5" />
          <input type="file" accept=".json" onChange={handleImportLore} className="hidden" />
        </label>
      </div>

      {/* Lorebooks List */}
      <div className="space-y-2">
        {books.map((book) => {
          const attached = attachedLorebookIds.includes(book.id);
          const expanded = expandedBook === book.id;
          return (
            <div key={book.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  onClick={() => setExpandedBook(expanded ? null : book.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0 accent-text" />
                  <span className="truncate font-medium text-white">{book.name}</span>
                  <span className="text-[10px] text-white/45">({book.entries.length})</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => toggleBookAttach(book.id)}
                    className={`rounded-lg px-2 py-1 text-[10px] font-medium transition ${
                      attached || book.is_global
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : 'bg-white/10 text-white/60 hover:text-white'
                    }`}
                  >
                    {book.is_global ? 'Global' : attached ? 'Active' : 'Attach'}
                  </button>
                  <button
                    onClick={async () => {
                      await api.deleteLorebook(book.id);
                      await loadBooks();
                      onRefresh();
                    }}
                    className="rounded p-1 text-white/40 hover:bg-red-500/20 hover:text-red-300"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {expanded && (
                <div className="mt-3 space-y-2.5 border-t border-white/10 pt-3">
                  {book.entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-white/10 bg-black/35 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-white/90">{entry.comment}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={async () => {
                              await api.updateLoreEntry(entry.id, { enabled: !entry.enabled });
                              await loadBooks();
                              onRefresh();
                            }}
                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                              entry.enabled
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-white/10 text-white/40'
                            }`}
                          >
                            {entry.enabled ? 'On' : 'Off'}
                          </button>
                          <button
                            onClick={async () => {
                              await api.deleteLoreEntry(entry.id);
                              await loadBooks();
                              onRefresh();
                            }}
                            className="text-white/40 hover:text-red-300"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-1 text-[10px] text-white/50">
                        Keys: {entry.constant ? 'Always Active' : entry.keys.join(', ') || 'None'}
                      </div>
                      <div className="mt-1 line-clamp-3 text-[11px] text-white/75">
                        {entry.content}
                      </div>
                    </div>
                  ))}

                  {/* Quick Add Entry */}
                  <div className="space-y-1.5 rounded-lg border border-dashed border-white/15 p-2.5">
                    <input
                      value={newEntryComment}
                      onChange={(e) => setNewEntryComment(e.target.value)}
                      placeholder="Entry title..."
                      className="w-full rounded border border-white/10 bg-black/40 px-2 py-1 text-xs text-white outline-none"
                    />
                    <input
                      value={newEntryKeys}
                      onChange={(e) => setNewEntryKeys(e.target.value)}
                      placeholder="Trigger keywords (comma-separated)..."
                      className="w-full rounded border border-white/10 bg-black/40 px-2 py-1 text-xs text-white outline-none"
                    />
                    <textarea
                      rows={3}
                      value={newEntryContent}
                      onChange={(e) => setNewEntryContent(e.target.value)}
                      placeholder="Lore text injected when keywords appear..."
                      className="w-full rounded border border-white/10 bg-black/40 p-2 text-xs text-white outline-none"
                    />
                    <button
                      onClick={() => handleAddEntry(book.id)}
                      className="w-full rounded-lg border accent-border accent-bg-soft py-1.5 text-xs text-white"
                    >
                      Add Lore Entry
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
