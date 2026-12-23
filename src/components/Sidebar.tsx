import React, { useState } from 'react';
import { useStore, Radius, IntersectionPoint, Group } from '../store/useStore';
import { Trash2, Eye, EyeOff, Plus, FolderOpen, Crosshair, Target, AlertCircle, ChevronDown, ChevronRight, Download, Save, LogOut, LogIn, Search, Locate, FileText, Layers } from 'lucide-react';
import { clsx } from 'clsx';
import { formatRadius, downloadFile, convertToCSV, convertToGeoJSON } from '../utils/format';
import { useMilesFeetInput } from '../hooks/useMilesFeetInput';
import { useCoordinateInput } from '../hooks/useCoordinateInput';
import { auth, googleProvider } from '../firebase';
import { distance } from '../utils/trilateration';
import { parseLocationString } from '../utils/locationParser';
import { linkWithPopup, signInWithPopup } from 'firebase/auth';
import { useAuthState } from 'react-firebase-hooks/auth';
import AddRadiusModal from './AddRadiusModal';

const AnalysisPanel = ({ bestFit, groupRadii, onExportCSV, onExportGeoJSON }: {
  bestFit: IntersectionPoint;
  groupRadii: Radius[];
  onExportCSV: () => void;
  onExportGeoJSON: () => void;
}) => {
  const [showResiduals, setShowResiduals] = useState(false);

  return (
    <div className="bg-dark-surface border border-dark-border rounded-lg p-3 my-2">
      <h3 className="text-xs font-bold text-dark-text-secondary uppercase mb-2 flex items-center gap-1">
        <Target size={14} /> Analysis Result
      </h3>
      
      <div className="bg-dark-bg rounded p-2 border border-dark-border shadow-sm">
        <div className="flex justify-between items-center mb-1">
          <span className="text-sm font-semibold text-dark-text-primary">Estimated Location</span>
          <span className={clsx(
            "text-[10px] font-bold px-1.5 py-0.5 rounded",
            bestFit.confidence > 0.8 ? "bg-green-900/30 text-green-400" : 
            bestFit.confidence > 0.5 ? "bg-orange-900/30 text-orange-400" : "bg-red-900/30 text-red-400"
          )}>
            {(bestFit.confidence * 100).toFixed(0)}% CONF
          </span>
        </div>
        <div className="text-xs font-mono text-dark-text-secondary select-all cursor-text mb-2 bg-dark-surface p-1 rounded">
          {bestFit.lat.toFixed(6)}, {bestFit.lng.toFixed(6)}
        </div>
        
        <div className="flex items-center gap-2 text-xs text-dark-text-secondary mb-2">
          <AlertCircle size={12} />
          <span>Uncertainty: ±{bestFit.errorRadius?.toFixed(1)}m</span>
        </div>

        <button 
          onClick={() => setShowResiduals(!showResiduals)}
          className="w-full flex items-center justify-between text-xs font-medium text-dark-text-secondary hover:text-dark-text-primary py-2 border-t border-dark-border mt-1 pt-1 min-h-[30px]"
        >
          <span>Residual Errors</span>
          {showResiduals ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>

        {showResiduals && (
          <div className="mt-2 space-y-1.5 border-l-2 border-dark-border pl-2">
            {groupRadii.filter(r => r.visible).map(r => {
              const dist = distance({ lat: bestFit.lat, lng: bestFit.lng }, { lat: r.lat, lng: r.lng });
              const residual = dist - r.radius;
              const isGood = Math.abs(residual) < (bestFit.errorRadius || 10);
              
              return (
                <div key={r.id} className="flex justify-between text-[10px] items-center">
                  <span className="text-dark-text-secondary truncate max-w-[140px]">{r.name}</span>
                  <span className={clsx(
                    "font-mono px-1 rounded",
                    isGood ? "text-green-400 bg-green-900/20" : "text-orange-400 bg-orange-900/20"
                  )}>
                    {residual > 0 ? '+' : ''}{residual.toFixed(1)}m
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-3 flex gap-2 border-t border-dark-border pt-3">
          <button 
            onClick={onExportCSV}
            className="flex-1 flex items-center justify-center gap-1 text-[10px] font-bold bg-dark-surface text-dark-text-secondary hover:bg-gray-700 py-2 rounded transition-colors border border-dark-border"
          >
            <Download size={12} /> CSV
          </button>
          <button 
            onClick={onExportGeoJSON}
            className="flex-1 flex items-center justify-center gap-1 text-[10px] font-bold bg-dark-surface text-dark-text-secondary hover:bg-gray-700 py-2 rounded transition-colors border border-dark-border"
          >
            <Download size={12} /> GeoJSON
          </button>
        </div>
      </div>
    </div>
  );
};

const Sidebar: React.FC = () => {
  const { 
    radii, 
    groups,
    addGroup,
    updateGroup,
    removeGroup,
    selectedRadiusId, 
    selectRadius, 
    addRadius,
    updateRadius,
    removeRadius,
    duplicateRadius,
    sidebarOpen,
    toggleSidebar,
    sidebarHeight,
    setSidebarHeight,
    showIntersections,
    toggleIntersectionDisplay,
    hideInputRadii,
    toggleHideInputRadii,
    intersections,
    clearAllRadii,
    setMapCenter,
    setMapZoom,
    setGeolocationDenied,
    setShowGeolocationWarning,
    showUngroupedAnalysis,
    toggleGroupAnalysis,
    toggleUngroupedAnalysis,
    locatingMode,
    setLocatingMode
    } = useStore();


  const [user] = useAuthState(auth);
  const [isGuest, setIsGuest] = useState(true);

  React.useEffect(() => {
    if (user) {
      setIsGuest(user.isAnonymous);
    }
  }, [user]);

  const [newGroupName, setNewGroupName] = useState('');
  const [isLocating, setIsLocating] = useState(false);
  
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [tempLocation, setTempLocation] = useState<{lat: number, lng: number} | null>(null);

  const selectedRadius = radii.find(r => r.id === selectedRadiusId);

  const handleExport = (groupRadii: Radius[], groupIntersections: IntersectionPoint[], format: 'csv' | 'geojson') => {
    if (format === 'csv') {
      const data = groupRadii.map(r => ({
        name: r.name,
        lat: r.lat,
        lng: r.lng,
        radius_m: r.radius,
        reliability: r.reliability || 100
      }));
      const csv = convertToCSV(data);
      downloadFile(csv, "radii_export.csv", "text/csv");
    } else {
      const geojson = convertToGeoJSON(groupRadii, groupIntersections);
      downloadFile(geojson, "trilateration_export.geojson", "application/json");
    }
  };

  const handleAddAtCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeolocationDenied(true);
      setShowGeolocationWarning(true);
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setTempLocation({ lat: latitude, lng: longitude });
        setIsLocating(false);
        setIsAddModalOpen(true);
      },
      (error) => {
        console.error("Error getting location:", error);
        setShowGeolocationWarning(true);
        setIsLocating(false);
      },
      { enableHighAccuracy: true }
    );
  };

  const handleConfirmAdd = async (radius: number, groupId: string | null, radiusMin?: number, radiusMax?: number) => {
    if (tempLocation) {
      try {
        await addRadius(tempLocation.lat, tempLocation.lng, auth.currentUser?.uid, { radius, radiusMin, radiusMax, groupId });
        setMapCenter(tempLocation.lat, tempLocation.lng);
        setMapZoom(13);
        setIsAddModalOpen(false);
        setTempLocation(null);
      } catch (error: any) {
        console.error("Failed to add location:", error);
        window.alert("Failed to add location: " + (error.message || "Unknown error"));
      }
    } else {
      console.warn("handleConfirmAdd called without tempLocation");
      setIsAddModalOpen(false);
    }
  };
  
  const handleClearAll = async () => {
    if (window.confirm("Are you sure you want to delete ALL locations and groups? This cannot be undone.")) {
      try {
        await clearAllRadii();
      } catch (error) {
        console.error("Failed to clear data:", error);
        window.alert("Failed to clear data. Please try again.");
      }
    }
  };

  const handleLinkAccount = async () => {
    if (!user) return;
    try {
      await linkWithPopup(user, googleProvider);
      await user.reload();
      await user.getIdToken(true);
      window.alert("Account successfully linked!");
    } catch (error: any) {
      console.error("Error linking account:", error);
      if (error.code === 'auth/credential-already-in-use') {
         if (window.confirm("This Google account is already associated with another user. Do you want to sign in with this account instead? (Note: Current temporary data will be lost if not saved)")) {
            try {
              await signInWithPopup(auth, googleProvider);
            } catch (signInError: any) {
              console.error("Error signing in:", signInError);
              window.alert("Failed to sign in: " + signInError.message);
            }
         }
      } else {
         window.alert("Failed to link account: " + error.message);
      }
    }
  };

  const handleGoogleSignIn = async () => {
    // A guest who picks Login instead of "Save Data (Link Google)"
    // switches to a different uid and orphans everything saved under
    // the anonymous account. Warn first when there's anything to lose.
    if (isGuest && (radii.length > 0 || groups.length > 0)) {
      const count = radii.length;
      const proceed = window.confirm(
        `You have ${count} guest location${count === 1 ? '' : 's'} that won't carry over if you log in — ` +
        `they belong to this guest session and will be lost.\n\n` +
        `To keep them, cancel and use "Save Data (Link Google)" instead.\n\n` +
        `Log in anyway and abandon the guest data?`
      );
      if (!proceed) return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      console.error("Error signing in:", error);
      window.alert("Failed to sign in: " + error.message);
    }
  };

  const handleSignOut = async () => {
    const message = isGuest
      ? "Sign out of this guest session? Guest locations belong to this session and won't come back."
      : "Sign out? Locations saved to your Google account will be here when you sign back in. " +
        "The map will switch to a fresh, empty guest session until then.";
    if (!window.confirm(message)) return;
    try {
      await auth.signOut();
    } catch (error: any) {
      console.error("Error signing out:", error);
      window.alert("Failed to sign out: " + error.message);
    }
  };

  const handleDeleteRadius = async (radius: Radius) => {
    if (!window.confirm(`Delete "${radius.name}"? This cannot be undone.`)) return;
    try {
      await removeRadius(radius.id);
    } catch (error) {
      console.error("Failed to delete location:", error);
      window.alert("Failed to delete location. Please try again.");
    }
  };

  const handleDeleteGroup = async (group: Group) => {
    const count = radii.filter(r => r.groupId === group.id).length;
    const message = count > 0
      ? `Delete group "${group.name}"? Its ${count} location${count === 1 ? '' : 's'} will become ungrouped (not deleted).`
      : `Delete group "${group.name}"?`;
    if (!window.confirm(message)) return;
    try {
      await removeGroup(group.id);
    } catch (error) {
      console.error("Failed to delete group:", error);
      window.alert("Failed to delete group. Please try again.");
    }
  };

  const handleLocatingMode = (mode: 'standard' | 'hybrid') => {
    setLocatingMode(mode);
    if (mode === 'hybrid') {
      // Initialize stored min/max (0.8x/1.2x) for any radius that
      // doesn't have them, so the edit fields, map annulus, and
      // trilateration all use the same values instead of the fields
      // showing derived numbers the map ignores.
      radii.forEach((r) => {
        if (r.radiusMin === undefined || r.radiusMax === undefined) {
          updateRadius(r.id, {
            radiusMin: r.radiusMin ?? r.radius * 0.8,
            radiusMax: r.radiusMax ?? r.radius * 1.2,
          });
        }
      });
    }
  };

  const handleCreateGroupAndReturnId = async (name: string): Promise<string> => {
    const randomColor = '#' + Math.floor(Math.random()*16777215).toString(16);
    try {
      const newGroupId = await addGroup(name, randomColor, auth.currentUser?.uid);
      return newGroupId;
    } catch (error) {
      console.error("Error creating group:", error);
      window.alert("Failed to create group. Please check your connection.");
      throw error; // Re-throw to indicate failure
    }
  };

  const handleFormSubmitForNewGroup = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newGroupName.trim()) {
      window.alert("Please enter a name for the new group.");
      return;
    }
    try {
      await handleCreateGroupAndReturnId(newGroupName);
      setNewGroupName(''); // Clear the input after successful submission
    } catch (error) {
      // Error handling is already in handleCreateGroupAndReturnId
    }
  };
  
  const getGroupedRadii = (groupId: string | null) => {
    if (groupId === null) {
      return radii.filter(r => !r.groupId || !groups.find(g => g.id === r.groupId));
    }
    return radii.filter(r => r.groupId === groupId);
  };
  
  const findBestFitForGroup = (groupRadii: Radius[]) => {
    if (groupRadii.length === 0) return undefined;
    const groupRadiiIds = new Set(groupRadii.map(r => r.id));
    return intersections.find(i => 
      i.type === 'best-fit' && 
      i.parents.length > 0 &&
      groupRadiiIds.has(i.parents[0])
    );
  };

  const dragHandleRef = React.useRef<HTMLDivElement>(null);
  const isDragging = React.useRef(false);

  const handleDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    isDragging.current = true;
    // For touch events, we need to prevent the default touch action
    if ('touches' in e) {
      e.preventDefault();
    }
    document.body.style.cursor = 'ns-resize';
    window.addEventListener('mousemove', handleDragMove);
    window.addEventListener('touchmove', handleDragMove);
    window.addEventListener('mouseup', handleDragEnd);
    window.addEventListener('touchend', handleDragEnd);
  };

  const handleDragMove = (e: MouseEvent | TouchEvent) => {
    if (!isDragging.current) return;
    
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    const newHeight = ((window.innerHeight - clientY) / window.innerHeight) * 100;
    
    setSidebarHeight(newHeight);
  };

  const handleDragEnd = () => {
    isDragging.current = false;
    document.body.style.cursor = 'default';
    window.removeEventListener('mousemove', handleDragMove);
    window.removeEventListener('touchmove', handleDragMove);
    window.removeEventListener('mouseup', handleDragEnd);
    window.removeEventListener('touchend', handleDragEnd);
  };

  if (!sidebarOpen && !selectedRadius) return null;

  return (
    <>
      <div className={clsx(
        "fixed md:absolute bottom-0 md:top-0 left-0 md:left-auto right-0",
        "h-[var(--sidebar-height)] md:h-full w-full md:w-80 bg-dark-bg shadow-xl z-10",
        "flex flex-col rounded-t-2xl md:rounded-none border-r border-dark-border",
        "transition-[height] duration-75 ease-out", // Smooth animation for height changes
        sidebarOpen ? "translate-y-0 md:translate-x-0" : "translate-y-full md:translate-y-0 md:translate-x-full"
      )}
      style={{ '--sidebar-height': `${sidebarHeight}vh` } as React.CSSProperties}
      >
        <div 
          ref={dragHandleRef}
          onMouseDown={handleDragStart}
          onTouchStart={handleDragStart}
          className="md:hidden w-full flex items-center justify-center pt-3 pb-2 cursor-ns-resize active:opacity-70"
          onClick={(e) => {
            // Prevent toggling sidebar if it was a drag
            if (isDragging.current) {
              e.stopPropagation();
              return;
            }
            toggleSidebar();
          }}
        >
          <div className="w-12 h-1.5 bg-gray-600 rounded-full" />
        </div>
        <div className="md:hidden border-b border-dark-border -mt-1"></div>

        <div className="p-4 border-b border-dark-border bg-dark-bg shrink-0">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-dark-text-primary flex items-center gap-3">
              <img src="/logo.png" alt="MapR" className="w-8 h-8 object-contain" />
              MapR
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={toggleSidebar}
                className="md:hidden p-2 rounded-full bg-dark-surface text-dark-text-secondary hover:text-dark-text-primary border border-dark-border transition-colors"
                title="Close Sidebar"
              >
                <ChevronDown size={20} />
              </button>
              <button
                onClick={toggleIntersectionDisplay}
                className={clsx(
                  "p-3 md:p-2 rounded-full transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center border border-dark-border",
                  showIntersections ? "bg-blue-900/30 text-blue-400 border-blue-500/50" : "bg-dark-surface text-dark-text-secondary hover:bg-gray-700"
                )}
                title="Toggle Intersection Calculation"
              >
                <Crosshair size={20} />
              </button>
              <button
                onClick={toggleHideInputRadii}
                className={clsx(
                  "p-3 md:p-2 rounded-full transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center border border-dark-border",
                  !hideInputRadii ? "bg-blue-900/30 text-blue-400 border-blue-500/50" : "bg-dark-surface text-dark-text-secondary hover:bg-gray-700"
                )}
                title="Toggle Input Circles Visibility"
              >
                <Layers size={20} />
              </button>
            </div>
          </div>
          
          {/* Mode Switcher */}
          <div className="flex p-1 bg-dark-surface rounded-lg mb-4 border border-dark-border">
            <button
              onClick={() => handleLocatingMode('standard')}
              className={clsx(
                "flex-1 py-1.5 text-xs font-bold rounded-md transition-all",
                locatingMode === 'standard' 
                  ? "bg-primary text-white shadow-sm" 
                  : "text-dark-text-secondary hover:text-dark-text-primary"
              )}
            >
              Standard
            </button>
            <button
              onClick={() => handleLocatingMode('hybrid')}
              className={clsx(
                "flex-1 py-1.5 text-xs font-bold rounded-md transition-all",
                locatingMode === 'hybrid' 
                  ? "bg-primary text-white shadow-sm" 
                  : "text-dark-text-secondary hover:text-dark-text-primary"
              )}
            >
              Hybrid (Range)
            </button>
          </div>

          <div className="space-y-3">
            <button 
              onClick={handleAddAtCurrentLocation}
              disabled={isLocating}
              className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-blue-600 text-white py-3 rounded-lg text-sm font-bold shadow-md transition-all active:scale-[0.98] disabled:opacity-70"
            >
              <Locate size={20} className={isLocating ? "animate-pulse" : ""} />
              {isLocating ? "Getting Location..." : "Add at My Location"}
            </button>
            <form onSubmit={handleFormSubmitForNewGroup} className="flex gap-2">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="New Group Name"
                className="flex-1 px-3 py-3 md:py-2 text-base md:text-sm bg-dark-surface border border-dark-border text-dark-text-primary rounded focus:outline-none focus:border-primary placeholder-gray-500"
              />
              <button 
                type="submit"
                disabled={!newGroupName.trim()}
                className="p-3 md:p-2 bg-primary text-white rounded hover:bg-blue-600 disabled:opacity-50 min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <Plus size={20} />
              </button>
            </form>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-6 bg-dark-bg pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-4">
          <div className="bg-dark-surface border border-dark-border rounded-lg p-3">
             <div className="flex items-center justify-between mb-2">
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-dark-text-secondary uppercase">Data & Account</span>
                  {user && (
                    <div className="flex flex-col mt-0.5" title={user.uid}>
                      {isGuest ? (
                        <span className="text-[10px] text-gray-500 font-mono">
                          Guest (ID: {user.uid.slice(0, 5)}...)
                        </span>
                      ) : (
                        <>
                          {user.displayName && (
                            <span className="text-[11px] font-bold text-dark-text-primary leading-tight">
                              {user.displayName}
                            </span>
                          )}
                          <span className="text-[10px] text-gray-400 font-mono truncate max-w-[150px]">
                            {user.email || user.uid}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
                {isGuest && (
                  <span className="text-[10px] bg-yellow-900/30 text-yellow-500 px-2 py-0.5 rounded border border-yellow-800">Guest</span>
                )}
                {!isGuest && user && (
                  <span className="text-[10px] bg-green-900/30 text-green-400 px-2 py-0.5 rounded border border-green-800">Synced</span>
                )}
             </div>
             <div className="space-y-2">
                {isGuest && (
                  <>
                    <button 
                      onClick={handleLinkAccount}
                      className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded text-sm font-medium transition-colors"
                    >
                      <Save size={16} /> Save Data (Link Google)
                    </button>
                    <button 
                      onClick={handleGoogleSignIn}
                      className="w-full flex items-center justify-center gap-2 bg-dark-surface hover:bg-gray-700 text-dark-text-primary border border-dark-border py-2 rounded text-sm font-medium transition-colors"
                    >
                      <LogIn size={16} /> Login with Google
                    </button>
                  </>
                )}
                {!isGuest && (
                  <button 
                    onClick={handleSignOut}
                    className="w-full flex items-center justify-center gap-2 bg-dark-surface hover:bg-gray-700 text-dark-text-primary border border-dark-border py-2 rounded text-sm font-medium transition-colors"
                  >
                    <LogOut size={16} /> Sign Out
                  </button>
                )}
                <button 
                  onClick={handleClearAll}
                  className="w-full flex items-center justify-center gap-2 bg-red-900/20 hover:bg-red-900/40 text-red-400 border border-red-900/50 py-2 rounded text-sm font-medium transition-colors"
                >
                  <Trash2 size={16} /> Clear All Data
                </button>
             </div>
          </div>

          {groups.map(group => {
            const groupRadii = getGroupedRadii(group.id);
            const bestFit = findBestFitForGroup(groupRadii);
            return (
              <div key={group.id} className="bg-dark-surface rounded-lg shadow-sm border border-dark-border overflow-hidden">
                <div className="p-3 bg-dark-bg flex items-center justify-between border-b border-dark-border">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <FolderOpen className="w-4 h-4 text-dark-text-secondary flex-shrink-0" />
                    <span className="font-semibold text-dark-text-primary text-sm truncate">{group.name}</span>
                    <label 
                      className="w-4 h-4 rounded-full flex-shrink-0 cursor-pointer border border-white/10 hover:border-white/50 transition-colors relative overflow-hidden" 
                      style={{ backgroundColor: group.color }}
                      title="Change Group Color"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="color"
                        value={group.color}
                        onChange={(e) => updateGroup(group.id, { color: e.target.value })}
                        className="opacity-0 w-full h-full absolute top-0 left-0 cursor-pointer"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-1">
                    {bestFit && (
                      <button
                        onClick={() => toggleGroupAnalysis(group.id)}
                        aria-label={`Toggle analysis for group ${group.name}`}
                        title="Toggle Analysis"
                        className={clsx("p-2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded", group.showAnalysis ? "text-blue-400 bg-blue-900/30" : "text-dark-text-secondary hover:text-dark-text-primary")}
                      >
                        <FileText size={16} />
                      </button>
                    )}
                    <button
                      onClick={() => updateGroup(group.id, { visible: !group.visible })}
                      aria-label={`Toggle visibility of group ${group.name}`}
                      title={group.visible ? "Hide Group" : "Show Group"}
                      className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-dark-text-secondary hover:text-dark-text-primary rounded"
                    >
                      {group.visible ? <Eye size={16} /> : <EyeOff size={16} />}
                    </button>
                    <button
                      onClick={() => handleDeleteGroup(group)}
                      aria-label={`Delete group ${group.name}`}
                      title="Delete Group"
                      className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-dark-text-secondary hover:text-danger rounded"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                {group.showAnalysis && bestFit && (
                  <AnalysisPanel 
                    bestFit={bestFit} 
                    groupRadii={groupRadii} 
                    onExportCSV={() => handleExport(groupRadii, intersections, 'csv')}
                    onExportGeoJSON={() => handleExport(groupRadii, intersections, 'geojson')}
                  />
                )}
                <div className="p-2 space-y-2">
                  {groupRadii.map(radius => (
                    <div 
                      key={radius.id}
                      onClick={() => selectRadius(radius.id)}
                      className={clsx(
                        "rounded p-2 border cursor-pointer transition-all flex items-center justify-between",
                        selectedRadiusId === radius.id ? "border-primary bg-blue-900/20" : "border-dark-border hover:border-gray-600"
                      )}
                    >
                      <span className="text-sm text-dark-text-primary truncate flex-1">{radius.name}</span>
                      <span className="text-[10px] text-dark-text-secondary mr-1">{formatRadius(radius.radius)}</span>
                      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: group.color }}></div>
                      <button
                        onClick={(e) => { e.stopPropagation(); updateRadius(radius.id, { visible: !radius.visible }); }}
                        aria-label={`Toggle visibility of ${radius.name}`}
                        title={radius.visible ? "Hide" : "Show"}
                        className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-dark-text-secondary hover:text-dark-text-primary rounded flex-shrink-0"
                      >
                        {radius.visible ? <Eye size={16} /> : <EyeOff size={16} />}
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDeleteRadius(radius); }}
                        aria-label={`Delete ${radius.name}`}
                        title="Delete"
                        className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-dark-text-secondary hover:text-danger rounded flex-shrink-0"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}

          <div>
            <div className="flex items-center justify-between px-1 mb-2">
              <h3 className="text-xs font-bold text-dark-text-secondary uppercase">Ungrouped</h3>
              {findBestFitForGroup(getGroupedRadii(null)) && (
                <button 
                  onClick={toggleUngroupedAnalysis}
                  className={clsx("p-1 rounded", showUngroupedAnalysis ? "text-blue-400 bg-blue-900/30" : "text-dark-text-secondary hover:text-dark-text-primary")}
                >
                  <FileText size={16} />
                </button>
              )}
            </div>
            {showUngroupedAnalysis && findBestFitForGroup(getGroupedRadii(null)) && (
              <AnalysisPanel 
                bestFit={findBestFitForGroup(getGroupedRadii(null))!} 
                groupRadii={getGroupedRadii(null)} 
                onExportCSV={() => handleExport(getGroupedRadii(null), intersections, 'csv')}
                onExportGeoJSON={() => handleExport(getGroupedRadii(null), intersections, 'geojson')}
              />
            )}
            <div className="space-y-2">
              {getGroupedRadii(null).map(radius => (
                <div 
                  key={radius.id}
                  onClick={() => selectRadius(radius.id)}
                  className={clsx(
                    "bg-dark-surface rounded-lg p-3 shadow-sm border-2 cursor-pointer transition-all",
                    selectedRadiusId === radius.id ? "border-primary" : "border-transparent hover:border-gray-700"
                  )}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-dark-text-primary truncate">{radius.name}</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => { e.stopPropagation(); updateRadius(radius.id, { visible: !radius.visible }); }}
                        aria-label={`Toggle visibility of ${radius.name}`}
                        title={radius.visible ? "Hide" : "Show"}
                        className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-dark-text-secondary hover:text-dark-text-primary rounded"
                      >
                        {radius.visible ? <Eye size={18} /> : <EyeOff size={18} />}
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDeleteRadius(radius); }}
                        aria-label={`Delete ${radius.name}`}
                        title="Delete"
                        className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-dark-text-secondary hover:text-danger rounded"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-dark-text-secondary">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: radius.color }}></div>
                    <span>{formatRadius(radius.radius)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {selectedRadius && (
          <div className="hidden md:flex md:flex-col bg-dark-bg border-t border-dark-border min-h-0 md:max-h-[60%]">
             {/* Edits save live on change, so Done only deselects (same as
                 the mobile sheet's Done / backdrop tap). Header sits outside
                 the scroll area so it's always reachable. */}
             <div className="flex justify-between items-center px-4 pt-3 pb-2 shrink-0">
                 <h3 className="font-bold text-lg text-dark-text-primary">Edit Location</h3>
                 <button onClick={() => selectRadius(null)} className="text-sm text-blue-400 font-semibold px-2 py-1 hover:text-blue-300">Done</button>
             </div>
             <div className="p-4 pt-2 min-h-0 overflow-y-auto">
               <EditPanel
                 key={selectedRadius.id}
                 selectedRadius={selectedRadius}
                 updateRadius={updateRadius}
                 onDelete={() => handleDeleteRadius(selectedRadius)}
                 onDuplicate={() => duplicateRadius(selectedRadius.id)}
                 groups={groups}
                 setMapCenter={setMapCenter}
                 setMapZoom={setMapZoom}
               />
             </div>
          </div>
        )}
      </div>

      {selectedRadius && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm" onClick={() => selectRadius(null)}>
          <div className="bg-dark-bg rounded-t-2xl shadow-2xl max-h-[85vh] overflow-y-auto w-full p-5" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
                 <h3 className="font-bold text-lg text-dark-text-primary">Edit Location</h3>
                 <button onClick={() => selectRadius(null)} className="text-sm text-blue-400 font-semibold px-2 py-1">Done</button>
            </div>
            <EditPanel
                 key={selectedRadius.id}
                 selectedRadius={selectedRadius}
                 updateRadius={updateRadius}
                 onDelete={() => handleDeleteRadius(selectedRadius)}
                 onDuplicate={() => duplicateRadius(selectedRadius.id)}
                 groups={groups}
                 setMapCenter={setMapCenter}
                 setMapZoom={setMapZoom}
            />
          </div>
        </div>
      )}

      <AddRadiusModal 
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onConfirm={handleConfirmAdd}
        groups={groups}
        onCreateGroup={handleCreateGroupAndReturnId}
        locatingMode={locatingMode}
      />
    </>
  );
};

const isValidLatLng = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) &&
  lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

interface EditPanelProps {
  selectedRadius: Radius;
  updateRadius: (id: string, updates: Partial<Radius>) => Promise<void>;
  onDelete: () => void;
  onDuplicate: () => void;
  groups: Group[];
  setMapCenter: (lat: number, lng: number) => void;
  setMapZoom: (zoom: number) => void;
}

const EditPanel = ({
  selectedRadius,
  updateRadius,
  onDelete,
  onDuplicate,
  groups,
  setMapCenter,
  setMapZoom
}: EditPanelProps) => {
  const { locatingMode, focusOverlap, toggleFocusOverlap } = useStore();
  const [locationInput, setLocationInput] = useState(`${selectedRadius.lat.toFixed(6)}, ${selectedRadius.lng.toFixed(6)}`);

  // Miles/feet field pairs. Decimal miles (e.g. 458.8) are accepted and
  // sync the feet field; see useMilesFeetInput for the exact semantics.
  // Editing the standard radius clears any stored hybrid range so a
  // later switch to hybrid re-derives 0.8x/1.2x from the new radius
  // instead of resurrecting stale min/max.
  const handleStandardRadius = (meters: number) =>
    updateRadius(selectedRadius.id, {
      radius: meters,
      radiusMin: undefined,
      radiusMax: undefined,
    });
  const radiusInput = useMilesFeetInput(selectedRadius.radius, handleStandardRadius);

  // Hybrid range: fields display stored min/max, or 0.8x/1.2x derived
  // when unset. The first edit writes BOTH bounds, so the map annulus
  // and trilateration (which fall back to the full radius when unset)
  // match what the fields show. Min must stay <= max; an out-of-order
  // edit is not saved and the field reverts on blur.
  const effectiveMin = selectedRadius.radiusMin ?? selectedRadius.radius * 0.8;
  const effectiveMax = selectedRadius.radiusMax ?? selectedRadius.radius * 1.2;
  const [hybridError, setHybridError] = useState<string | null>(null);
  const handleMinRadius = (meters: number) => {
    if (meters > effectiveMax) {
      setHybridError('Min radius must be less than or equal to max radius — change not saved. Raise max first.');
      return;
    }
    setHybridError(null);
    updateRadius(selectedRadius.id, { radiusMin: meters, radiusMax: effectiveMax });
  };
  const handleMaxRadius = (meters: number) => {
    if (meters < effectiveMin) {
      setHybridError('Max radius must be greater than or equal to min radius — change not saved. Lower min first.');
      return;
    }
    setHybridError(null);
    updateRadius(selectedRadius.id, { radiusMin: effectiveMin, radiusMax: meters });
  };
  const minRadiusInput = useMilesFeetInput(effectiveMin, handleMinRadius);
  const maxRadiusInput = useMilesFeetInput(effectiveMax, handleMaxRadius);

  // If hybrid mode is already on when this radius is selected (mode
  // switch initializes all radii, but a radius can also arrive later),
  // persist the derived bounds so display and map agree.
  React.useEffect(() => {
    if (
      locatingMode === 'hybrid' &&
      (selectedRadius.radiusMin === undefined || selectedRadius.radiusMax === undefined)
    ) {
      updateRadius(selectedRadius.id, {
        radiusMin: effectiveMin,
        radiusMax: effectiveMax,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locatingMode, selectedRadius.id, selectedRadius.radiusMin, selectedRadius.radiusMax]);

  // Lat/lng text drafts: intermediate states ("-", "29.", "") are kept
  // as typed and never emitted, so retyping a coordinate can't eat the
  // minus/decimal or write NaN. See useCoordinateInput.
  const latInput = useCoordinateInput(selectedRadius.lat, -90, 90, (lat) =>
    updateRadius(selectedRadius.id, { lat })
  );
  const lngInput = useCoordinateInput(selectedRadius.lng, -180, 180, (lng) =>
    updateRadius(selectedRadius.id, { lng })
  );

  React.useEffect(() => {
    setLocationInput(`${selectedRadius.lat.toFixed(6)}, ${selectedRadius.lng.toFixed(6)}`);
  }, [selectedRadius.lat, selectedRadius.lng]);

  const performSearch = async (val: string) => {
    const parsed = parseLocationString(val);
    if (parsed && isValidLatLng(parsed.lat, parsed.lng)) {
      updateRadius(selectedRadius.id, { lat: parsed.lat, lng: parsed.lng });
      setMapCenter(parsed.lat, parsed.lng);
      setMapZoom(13);
      return;
    }

    if (val.trim().length > 3) {
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(val)}`
        );
        const results = await response.json();
        if (results && results.length > 0) {
          const result = results[0];
          const lat = parseFloat(result.lat);
          const lng = parseFloat(result.lon);
          if (!isValidLatLng(lat, lng)) return;
          updateRadius(selectedRadius.id, { lat, lng });
          setMapCenter(lat, lng);
          setMapZoom(13);
        }
      } catch (e) {
        console.error("Geocoding failed", e);
      }
    }
  };

  React.useEffect(() => {
    const timer = setTimeout(() => {
      const parsed = parseLocationString(locationInput);
      if (parsed && isValidLatLng(parsed.lat, parsed.lng)) {
        updateRadius(selectedRadius.id, { lat: parsed.lat, lng: parsed.lng });
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [locationInput, selectedRadius.id, updateRadius]);

  const handleLocationChange = (val: string) => {
    setLocationInput(val);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      performSearch(locationInput);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-medium text-dark-text-secondary mb-1">Name</label>
        <input 
          type="text" 
          value={selectedRadius.name}
          onChange={(e) => updateRadius(selectedRadius.id, { name: e.target.value })}
          className="w-full px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-dark-text-secondary mb-1">Location / Coordinates</label>
        <div className="flex gap-2">
          <input 
            type="text" 
            value={locationInput}
            onChange={(e) => handleLocationChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => performSearch(locationInput)}
            placeholder="Paste coordinates or address..."
            className="flex-1 px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary text-sm"
          />
          <button 
            onClick={() => performSearch(locationInput)}
            className="p-2 bg-dark-surface border border-dark-border rounded text-dark-text-secondary hover:text-dark-text-primary transition-colors"
            title="Search/Update Location"
          >
            <Search size={18} />
          </button>
        </div>
      </div>
      <div>
        <label className="block text-xs font-medium text-dark-text-secondary mb-1">Group</label>
        <select
          value={selectedRadius.groupId || ''}
          onChange={(e) => updateRadius(selectedRadius.id, { groupId: e.target.value || null })}
          className="w-full px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary mb-3"
        >
          <option value="">Ungrouped</option>
          {groups.map(g => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="block text-xs font-medium text-dark-text-secondary mb-1">Notes</label>
        <textarea 
          value={selectedRadius.notes || ''}
          onChange={(e) => updateRadius(selectedRadius.id, { notes: e.target.value })}
          placeholder="Add details about this location..."
          rows={2}
          className="w-full px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary text-sm resize-none placeholder-gray-600"
        />
      </div>

      <div className="border-t border-dark-border pt-3 pb-1">
        <label className="block text-xs font-bold text-dark-text-secondary uppercase mb-2">Appearance</label>
        
        <div className="grid grid-cols-2 gap-3 mb-2">
          {/* Color Picker */}
          <div>
            <label className="block text-xs font-medium text-dark-text-secondary mb-1">Color</label>
            <div className="flex items-center gap-2">
              <input 
                type="color" 
                value={selectedRadius.color}
                onChange={(e) => updateRadius(selectedRadius.id, { color: e.target.value })}
                disabled={!!selectedRadius.groupId}
                className={clsx("w-full h-8 rounded cursor-pointer bg-dark-surface border border-dark-border p-0.5", !!selectedRadius.groupId && "opacity-50 cursor-not-allowed")}
                title={selectedRadius.groupId ? "Inherited from Group" : "Change Color"}
              />
            </div>
          </div>

           {/* Border Style */}
           <div>
              <label className="block text-xs font-medium text-dark-text-secondary mb-1">Border Style</label>
              <select
                value={selectedRadius.borderStyle}
                onChange={(e) => updateRadius(selectedRadius.id, { borderStyle: e.target.value as Radius['borderStyle'] })}
                disabled={!(selectedRadius.outline ?? true)}
                className="w-full h-8 bg-dark-surface border border-dark-border rounded px-2 text-xs text-dark-text-primary focus:outline-none focus:border-primary disabled:opacity-50"
              >
                <option value="solid">Solid</option>
                <option value="dashed">Dashed</option>
                <option value="dotted">Dotted</option>
              </select>
           </div>
        </div>

        <div className="flex items-center gap-4 mb-2">
             <label className="flex items-center gap-2 cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={selectedRadius.fill}
                  onChange={(e) => updateRadius(selectedRadius.id, { fill: e.target.checked })}
                  className="rounded border-gray-600 bg-dark-bg text-primary focus:ring-primary"
                />
                <span className="text-xs font-medium text-dark-text-secondary">Fill</span>
             </label>

             <label className="flex items-center gap-2 cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={selectedRadius.outline ?? true}
                  onChange={(e) => updateRadius(selectedRadius.id, { outline: e.target.checked })}
                  className="rounded border-gray-600 bg-dark-bg text-primary focus:ring-primary"
                />
                <span className="text-xs font-medium text-dark-text-secondary">Outline</span>
             </label>
        </div>

        {selectedRadius.fill && (
           <div className="flex items-center gap-2">
              <span className="text-[10px] text-dark-text-secondary w-12">Opacity</span>
              <input 
                type="range" min="0" max="1" step="0.1" 
                value={selectedRadius.opacity}
                onChange={(e) => updateRadius(selectedRadius.id, { opacity: parseFloat(e.target.value) })}
                className="flex-1 h-1.5 bg-gray-700 rounded-lg appearance-none cursor-pointer"
              />
              <span className="text-[10px] text-dark-text-secondary w-8 text-right">{(selectedRadius.opacity * 100).toFixed(0)}%</span>
           </div>
        )}
      </div>

      <div className="flex gap-3">
        <div className="flex-1">
          <label className="block text-xs font-medium text-dark-text-secondary mb-1">Latitude</label>
          <input
            type="text" inputMode="decimal" aria-label="Latitude" value={latInput.value}
            onChange={(e) => latInput.onChange(e.target.value)}
            onBlur={latInput.onBlur}
            className="w-full px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary"
          />
        </div>
        <div className="flex-1">
          <label className="block text-xs font-medium text-dark-text-secondary mb-1">Longitude</label>
          <input
            type="text" inputMode="decimal" aria-label="Longitude" value={lngInput.value}
            onChange={(e) => lngInput.onChange(e.target.value)}
            onBlur={lngInput.onBlur}
            className="w-full px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary"
          />
        </div>
      </div>
      {locatingMode === 'standard' ? (
        <>
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="block text-xs font-medium text-dark-text-secondary mb-1">Miles</label>
              <input
                type="number" step="any" min="0" inputMode="decimal" aria-label="Miles"
                value={radiusInput.milesValue}
                onChange={(e) => radiusInput.onMilesChange(e.target.value)}
                onBlur={radiusInput.onBlur}
                className="w-full px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary"
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs font-medium text-dark-text-secondary mb-1">Feet</label>
              <input
                type="number" step="any" min="0" inputMode="decimal" aria-label="Feet"
                value={radiusInput.feetValue}
                onChange={(e) => radiusInput.onFeetChange(e.target.value)}
                onBlur={radiusInput.onBlur}
                className="w-full px-3 py-2 bg-dark-surface border border-dark-border rounded focus:outline-none focus:border-primary text-dark-text-primary"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-dark-text-secondary mb-1">Radius Adjuster</label>
            {/* Dynamic range: max always covers the current radius
                (with headroom), so nudging the slider can never snap
                a typed 458.8 mi radius down to the old ~50 mi cap.
                Step scales with range; small radii keep 10 m steps. */}
            {(() => {
              const sliderMax = Math.max(80467, Math.ceil(selectedRadius.radius * 1.25));
              const sliderMin = Math.min(100, Math.floor(selectedRadius.radius));
              const sliderStep = Math.max(10, Math.round(sliderMax / 1000));
              return (
                <input
                  type="range" aria-label="Radius Adjuster"
                  min={sliderMin} max={sliderMax} step={sliderStep}
                  value={selectedRadius.radius}
                  onChange={(e) => handleStandardRadius(Number(e.target.value))}
                  className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
                />
              );
            })()}
            <div className="text-[10px] text-dark-text-secondary mt-1 text-right italic">
              {formatRadius(selectedRadius.radius)}
            </div>
          </div>
        </>
      ) : (
        <div className="space-y-4 bg-dark-surface/50 p-3 rounded-lg border border-dark-border">
          <div className="flex items-center justify-between mb-2 border-b border-dark-border/30 pb-2">
            <div className="flex items-center gap-2">
               <Target size={14} className="text-primary" />
               <span className="text-[10px] font-bold text-dark-text-secondary uppercase">Hybrid Range (Annulus)</span>
            </div>
            <button
              onClick={toggleFocusOverlap}
              className={clsx(
                "flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold transition-all border",
                focusOverlap 
                  ? "bg-primary text-white border-primary" 
                  : "bg-dark-surface text-dark-text-secondary border-dark-border hover:border-primary/50"
              )}
            >
              {focusOverlap ? "FOCUS: OVERLAP" : "FOCUS: ALL"}
            </button>
          </div>
          
          <div>
            <label className="block text-[10px] font-medium text-dark-text-secondary mb-1">MIN RADIUS (Farther than...)</label>
            <div className="flex gap-2">
              <input
                type="number" step="any" min="0" inputMode="decimal" aria-label="Min miles"
                value={minRadiusInput.milesValue}
                onChange={(e) => minRadiusInput.onMilesChange(e.target.value)}
                onBlur={() => { minRadiusInput.onBlur(); if (hybridError) { minRadiusInput.reset(); setHybridError(null); } }}
                className="flex-1 px-2 py-1 bg-dark-bg border border-dark-border rounded text-xs text-dark-text-primary"
              />
              <span className="text-[10px] flex items-center">mi</span>
              <input
                type="number" step="any" min="0" inputMode="decimal" aria-label="Min feet"
                value={minRadiusInput.feetValue}
                onChange={(e) => minRadiusInput.onFeetChange(e.target.value)}
                onBlur={() => { minRadiusInput.onBlur(); if (hybridError) { minRadiusInput.reset(); setHybridError(null); } }}
                className="flex-1 px-2 py-1 bg-dark-bg border border-dark-border rounded text-xs text-dark-text-primary"
              />
              <span className="text-[10px] flex items-center">ft</span>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-medium text-dark-text-secondary mb-1">MAX RADIUS (No farther than...)</label>
            <div className="flex gap-2">
              <input
                type="number" step="any" min="0" inputMode="decimal" aria-label="Max miles"
                value={maxRadiusInput.milesValue}
                onChange={(e) => maxRadiusInput.onMilesChange(e.target.value)}
                onBlur={() => { maxRadiusInput.onBlur(); if (hybridError) { maxRadiusInput.reset(); setHybridError(null); } }}
                className="flex-1 px-2 py-1 bg-dark-bg border border-dark-border rounded text-xs text-dark-text-primary"
              />
              <span className="text-[10px] flex items-center">mi</span>
              <input
                type="number" step="any" min="0" inputMode="decimal" aria-label="Max feet"
                value={maxRadiusInput.feetValue}
                onChange={(e) => maxRadiusInput.onFeetChange(e.target.value)}
                onBlur={() => { maxRadiusInput.onBlur(); if (hybridError) { maxRadiusInput.reset(); setHybridError(null); } }}
                className="flex-1 px-2 py-1 bg-dark-bg border border-dark-border rounded text-xs text-dark-text-primary"
              />
              <span className="text-[10px] flex items-center">ft</span>
            </div>
          </div>

          {hybridError && (
            <p role="alert" className="text-[11px] text-red-400 flex items-center gap-1">
              <AlertCircle size={12} className="flex-shrink-0" /> {hybridError}
            </p>
          )}
        </div>
      )}

      <div className="flex gap-3 border-t border-dark-border pt-3">
        <button
          onClick={onDuplicate}
          className="flex-1 flex items-center justify-center gap-2 bg-dark-surface hover:bg-gray-700 text-dark-text-primary border border-dark-border py-2 rounded text-sm font-medium transition-colors"
        >
          Duplicate
        </button>
        <button
          onClick={onDelete}
          className="flex-1 flex items-center justify-center gap-2 bg-red-900/20 hover:bg-red-900/40 text-red-400 border border-red-900/50 py-2 rounded text-sm font-medium transition-colors"
        >
          <Trash2 size={16} /> Delete Location
        </button>
      </div>
    </div>
  );
};

export default Sidebar;