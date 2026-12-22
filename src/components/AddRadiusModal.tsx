import React, { useState, useEffect } from 'react';
import { Group } from '../store/useStore';
import { imperialToMeters } from '../utils/format';
import { useMilesFeetInput } from '../hooks/useMilesFeetInput';
import { X, Target } from 'lucide-react';

interface AddRadiusModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (radius: number, groupId: string | null, radiusMin?: number, radiusMax?: number) => void;
  groups: Group[];
  onCreateGroup: (name: string) => Promise<string>;
  locatingMode: 'standard' | 'hybrid';
}

const AddRadiusModal: React.FC<AddRadiusModalProps> = ({ isOpen, onClose, onConfirm, groups, onCreateGroup, locatingMode }) => {
  // Distances are held in meters (the storage format); the miles/feet
  // field pairs are views onto them via useMilesFeetInput, which accepts
  // decimal miles (e.g. 458.8) and keeps the feet field in sync.
  const [radiusMeters, setRadiusMeters] = useState(() => imperialToMeters(0, 2500));
  const [minMeters, setMinMeters] = useState(() => imperialToMeters(0, 2000));
  const [maxMeters, setMaxMeters] = useState(() => imperialToMeters(0, 3000));

  const radiusInput = useMilesFeetInput(radiusMeters, setRadiusMeters);
  const minRadiusInput = useMilesFeetInput(minMeters, setMinMeters);
  const maxRadiusInput = useMilesFeetInput(maxMeters, setMaxMeters);
  const { reset: resetRadiusInput } = radiusInput;
  const { reset: resetMinRadiusInput } = minRadiusInput;
  const { reset: resetMaxRadiusInput } = maxRadiusInput;

  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [newGroupName, setNewGroupName] = useState<string>('');
  const [isCreatingNewGroup, setIsCreatingNewGroup] = useState<boolean>(false);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setRadiusMeters(imperialToMeters(0, 2500));
      setMinMeters(imperialToMeters(0, 2000));
      setMaxMeters(imperialToMeters(0, 3000));
      resetRadiusInput();
      resetMinRadiusInput();
      resetMaxRadiusInput();
      setSelectedGroupId('');
      setNewGroupName('');
      setIsCreatingNewGroup(false);
    }
  }, [isOpen, resetRadiusInput, resetMinRadiusInput, resetMaxRadiusInput]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    let radius: number;
    let radiusMin: number | undefined;
    let radiusMax: number | undefined;

    if (locatingMode === 'hybrid') {
      radiusMin = minMeters;
      radiusMax = maxMeters;
      radius = (radiusMin + radiusMax) / 2;
    } else {
      radius = radiusMeters;
    }

    let finalGroupId: string | null = selectedGroupId || null;

    if (isCreatingNewGroup) {
      if (!newGroupName.trim()) {
        alert("Please enter a name for the new group.");
        return;
      }
      try {
        finalGroupId = await onCreateGroup(newGroupName);
      } catch (err) {
        console.error("Failed to create group", err);
        return;
      }
    }
    
    if (radius <= 0 && (!radiusMax || radiusMax <= 0)) {
      alert("Radius distance must be greater than zero.");
      return;
    }
    
    onConfirm(radius, finalGroupId, radiusMin, radiusMax);
  };

  const isFormValid = () => {
    const isGroupValid = !isCreatingNewGroup || (isCreatingNewGroup && newGroupName.trim() !== '');
    
    if (locatingMode === 'hybrid') {
      // Max must be > 0, and max must be >= min
      return isGroupValid && maxMeters > 0 && maxMeters >= minMeters;
    } else {
      // Meters must be > 0 for standard mode
      return isGroupValid && radiusMeters > 0;
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-dark-bg border border-dark-border rounded-xl shadow-2xl w-full max-w-sm max-h-[90dvh] flex flex-col overflow-hidden animate-in fade-in zoom-in duration-200">
        <div className="flex items-center justify-between p-4 border-b border-dark-border bg-dark-surface shrink-0">
          <h3 className="font-bold text-lg text-dark-text-primary">Add Location</h3>
          <button 
            onClick={onClose}
            className="text-dark-text-secondary hover:text-dark-text-primary transition-colors"
          >
            <X size={20} />
          </button>
        </div>
        
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto min-h-0">
          {locatingMode === 'standard' ? (
            <div>
              <label className="block text-sm font-medium text-dark-text-secondary mb-1">Radius Distance</label>
              <div className="flex gap-3">
                <div className="flex-1">
                  <div className="relative">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      aria-label="Miles"
                      value={radiusInput.milesValue}
                      onChange={(e) => radiusInput.onMilesChange(e.target.value)}
                      onBlur={radiusInput.onBlur}
                      className="w-full px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary"
                    />
                    <span className="absolute right-3 top-2 text-xs text-dark-text-secondary font-medium pointer-events-none">mi</span>
                  </div>
                </div>
                <div className="flex-1">
                  <div className="relative">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      aria-label="Feet"
                      value={radiusInput.feetValue}
                      onChange={(e) => radiusInput.onFeetChange(e.target.value)}
                      onBlur={radiusInput.onBlur}
                      className="w-full px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary"
                    />
                    <span className="absolute right-3 top-2 text-xs text-dark-text-secondary font-medium pointer-events-none">ft</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-primary/10 p-3 rounded-lg border border-primary/20">
                <div className="flex items-center gap-2 mb-3">
                   <Target size={16} className="text-primary" />
                   <span className="text-xs font-bold text-dark-text-primary uppercase">Hybrid Range</span>
                </div>
                
                <div className="space-y-3">
                  <div>
                    <label className="block text-[10px] font-bold text-dark-text-secondary mb-1 uppercase tracking-wider">Min Distance (Farther than...)</label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          type="number" step="any" min="0" inputMode="decimal" aria-label="Min miles"
                          value={minRadiusInput.milesValue}
                          onChange={(e) => minRadiusInput.onMilesChange(e.target.value)}
                          onBlur={minRadiusInput.onBlur}
                          className="w-full pl-2 pr-6 py-1.5 bg-dark-bg border border-dark-border rounded text-xs text-dark-text-primary focus:border-primary outline-none"
                        />
                        <span className="absolute right-2 top-1.5 text-[10px] text-dark-text-secondary">mi</span>
                      </div>
                      <div className="relative flex-1">
                        <input
                          type="number" step="any" min="0" inputMode="decimal" aria-label="Min feet"
                          value={minRadiusInput.feetValue}
                          onChange={(e) => minRadiusInput.onFeetChange(e.target.value)}
                          onBlur={minRadiusInput.onBlur}
                          className="w-full pl-2 pr-6 py-1.5 bg-dark-bg border border-dark-border rounded text-xs text-dark-text-primary focus:border-primary outline-none"
                        />
                        <span className="absolute right-2 top-1.5 text-[10px] text-dark-text-secondary">ft</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-dark-text-secondary mb-1 uppercase tracking-wider">Max Distance (No farther than...)</label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          type="number" step="any" min="0" inputMode="decimal" aria-label="Max miles"
                          value={maxRadiusInput.milesValue}
                          onChange={(e) => maxRadiusInput.onMilesChange(e.target.value)}
                          onBlur={maxRadiusInput.onBlur}
                          className="w-full pl-2 pr-6 py-1.5 bg-dark-bg border border-dark-border rounded text-xs text-dark-text-primary focus:border-primary outline-none"
                        />
                        <span className="absolute right-2 top-1.5 text-[10px] text-dark-text-secondary">mi</span>
                      </div>
                      <div className="relative flex-1">
                        <input
                          type="number" step="any" min="0" inputMode="decimal" aria-label="Max feet"
                          value={maxRadiusInput.feetValue}
                          onChange={(e) => maxRadiusInput.onFeetChange(e.target.value)}
                          onBlur={maxRadiusInput.onBlur}
                          className="w-full pl-2 pr-6 py-1.5 bg-dark-bg border border-dark-border rounded text-xs text-dark-text-primary focus:border-primary outline-none"
                        />
                        <span className="absolute right-2 top-1.5 text-[10px] text-dark-text-secondary">ft</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-dark-text-secondary mb-1">Assign to Group</label>
            <select
              value={isCreatingNewGroup ? 'create-new-group' : selectedGroupId}
              onChange={(e) => {
                if (e.target.value === 'create-new-group') {
                  setIsCreatingNewGroup(true);
                  setSelectedGroupId('');
                } else {
                  setIsCreatingNewGroup(false);
                  setSelectedGroupId(e.target.value);
                }
              }}
              className="w-full px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary"
            >
              <option value="">Ungrouped</option>
              {groups.map(g => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
              <option value="create-new-group">Create New Group...</option>
            </select>
            {isCreatingNewGroup && (
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Enter new group name"
                className="w-full px-3 py-2 mt-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary"
              />
            )}
          </div>

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 bg-dark-surface border border-dark-border rounded text-dark-text-primary font-medium hover:bg-gray-700 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isFormValid()}
              className="flex-1 py-2.5 bg-primary rounded text-white font-medium hover:bg-blue-600 transition-colors shadow-lg shadow-blue-900/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Add Location
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddRadiusModal;