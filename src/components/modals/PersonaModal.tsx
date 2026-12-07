import React, { useState } from 'react';
import { Check, Plus, Star, Trash2, X } from 'lucide-react';
import type { Persona } from '../../types';
import { api } from '../../api';

interface PersonaModalProps {
  open: boolean;
  personas: Persona[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
}

export const PersonaModal: React.FC<PersonaModalProps> = ({
  open,
  personas,
  onClose,
  onRefresh,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  if (!open) return null;

  const handleSave = async () => {
    if (!name.trim()) return;
    if (editingId) {
      await api.updatePersona(editingId, { name: name.trim(), description });
      setEditingId(null);
    } else {
      await api.createPersona({ name: name.trim(), description });
    }
    setName('');
    setDescription('');
    await onRefresh();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="w-full max-w-xl rounded-3xl border border-white/15 bg-neutral-950/95 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="font-display text-2xl text-white">Your Personas</h2>
            <p className="text-xs text-white/50">
              Switch who you play as across different roleplays (replaces {'{{user}}'}).
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 max-h-60 space-y-2 overflow-y-auto pr-1">
          {personas.map((p) => (
            <div
              key={p.id}
              className="flex items-start justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-white">{p.name}</span>
                  {p.is_default === 1 && (
                    <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] accent-text">
                      Default
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-white/60">{p.description}</p>
              </div>

              <div className="flex items-center gap-1">
                {p.is_default !== 1 && (
                  <button
                    onClick={async () => {
                      await api.updatePersona(p.id, { is_default: 1 });
                      await onRefresh();
                    }}
                    title="Set as default"
                    className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-amber-300"
                  >
                    <Star className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  onClick={() => {
                    setEditingId(p.id);
                    setName(p.name);
                    setDescription(p.description);
                  }}
                  className="rounded px-2 py-1 text-[11px] text-white/70 hover:bg-white/10"
                >
                  Edit
                </button>
                {personas.length > 1 && (
                  <button
                    onClick={async () => {
                      await api.deletePersona(p.id);
                      await onRefresh();
                    }}
                    className="rounded p-1 text-white/40 hover:bg-red-500/20 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 space-y-2.5 border-t border-white/10 pt-4 text-xs">
          <div className="font-medium text-white/80">
            {editingId ? 'Edit Persona' : 'Create New Persona'}
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Persona name..."
            className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-white outline-none"
          />
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Appearance, demeanor, background (avoid hardcoding outfits that change)..."
            className="w-full rounded-xl border border-white/10 bg-black/50 p-2.5 text-white outline-none"
          />
          <div className="flex justify-end gap-2">
            {editingId && (
              <button
                onClick={() => {
                  setEditingId(null);
                  setName('');
                  setDescription('');
                }}
                className="rounded-xl border border-white/10 px-4 py-2 text-white/65"
              >
                Cancel
              </button>
            )}
            <button
              onClick={handleSave}
              className="flex items-center gap-1.5 rounded-xl border accent-border accent-bg-soft px-4 py-2 font-medium text-white"
            >
              {editingId ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {editingId ? 'Update Persona' : 'Add Persona'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
