import { useState, useRef, useCallback, useEffect } from 'react';
import { Canvas, ThreeEvent, useThree } from '@react-three/fiber';
import { OrbitControls, Sky, Stars } from '@react-three/drei';
import * as THREE from 'three';
import Terrain, { TERRAIN_SIZE } from './Terrain';
import DataLayers from './DataLayers';
import ProfileTool from './ProfileTool';
import Markers from './Markers';
import { terrainRegions, dataLayers, TerrainRegion, Marker, getHeightAt, getLatLon } from './terrainData';

type ProfilePoint = { x: number; z: number };
type Profile3D = THREE.Vector3[] | null;

function CameraController({
  targetMarker,
  controlsRef,
}: {
  targetMarker: Marker | null;
  controlsRef: React.MutableRefObject<any>;
}) {
  const { camera } = useThree();

  useEffect(() => {
    if (!targetMarker || !controlsRef.current) return;

    const halfSize = TERRAIN_SIZE / 2;
    const maxHeight = TERRAIN_SIZE * 0.45;
    const worldX = (targetMarker.nx - 0.5) * TERRAIN_SIZE;
    const worldZ = (targetMarker.nz - 0.5) * TERRAIN_SIZE;
    const worldY = targetMarker.height * maxHeight;

    const targetPos = new THREE.Vector3(worldX, worldY + 0.5, worldZ);
    const offset = new THREE.Vector3(6, 5, 6);
    const newCamPos = targetPos.clone().add(offset);

    const startCamPos = camera.position.clone();
    const startTarget = controlsRef.current.target.clone();
    const duration = 600;
    const startTime = performance.now();

    const animate = () => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(1, elapsed / duration);
      const ease = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;

      camera.position.lerpVectors(startCamPos, newCamPos, ease);
      controlsRef.current.target.lerpVectors(startTarget, targetPos, ease);
      controlsRef.current.update();

      if (t < 1) requestAnimationFrame(animate);
    };
    animate();
  }, [targetMarker, camera, controlsRef]);

  return null;
}

export default function App() {
  const [activeRegion, setActiveRegion] = useState<string>('plateau');
  const [activeLayers, setActiveLayers] = useState<string[]>(['markers']);
  const [hoverInfo, setHoverInfo] = useState<{
    lat: number; lon: number; elev: number; screenX: number; screenY: number;
  } | null>(null);
  const [profileMode, setProfileMode] = useState(false);
  const [profilePoints2D, setProfilePoints2D] = useState<ProfilePoint[]>([]);
  const [profilePoints3D, setProfilePoints3D] = useState<Profile3D>(null);
  const [showProfile, setShowProfile] = useState(false);

  const [markerMode, setMarkerMode] = useState(false);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [pendingMarker, setPendingMarker] = useState<{ nx: number; nz: number; height: number } | null>(null);
  const [markerNameInput, setMarkerNameInput] = useState('');
  const [focusedMarkerId, setFocusedMarkerId] = useState<string | null>(null);
  const [targetMarker, setTargetMarker] = useState<Marker | null>(null);
  const [editingMarkerId, setEditingMarkerId] = useState<string | null>(null);

  const tooltipRef = useRef<HTMLDivElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<any>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);

  const region = terrainRegions.find((r) => r.id === activeRegion)!;
  const markersVisible = activeLayers.includes('markers');

  const toggleLayer = (id: string) => {
    setActiveLayers((prev) =>
      prev.includes(id) ? prev.filter((l) => l !== id) : [...prev, id]
    );
  };

  const handlePointerMove = useCallback(
    (point: THREE.Vector3, nx: number, nz: number, height: number, event?: PointerEvent) => {
      if (!region) return;
      const lat = region.baseLat + (1 - nz) * 4 - 2;
      const lon = region.baseLon + nx * 6 - 3;
      const elev = Math.round(height * 8000);

      let screenX = 0;
      let screenY = 0;
      if (event) {
        const rect = canvasWrapRef.current?.getBoundingClientRect();
        if (rect) {
          screenX = event.clientX - rect.left;
          screenY = event.clientY - rect.top;
        }
      }

      setHoverInfo({ lat, lon, elev, screenX, screenY });
    },
    [region]
  );

  const handleProfileClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      if (!profileMode) return;
      e.stopPropagation();
      const point = e.point;
      const halfSize = TERRAIN_SIZE / 2;
      const nx = (point.x + halfSize) / TERRAIN_SIZE;
      const nz = (point.z + halfSize) / TERRAIN_SIZE;

      const newPoint = { x: nx, z: nz };
      const newPoints = [...profilePoints2D, newPoint];

      if (newPoints.length === 1) {
        setProfilePoints2D(newPoints);
        setProfilePoints3D([point.clone()]);
      } else if (newPoints.length === 2) {
        setProfilePoints2D(newPoints);
        setProfilePoints3D([profilePoints3D![0], point.clone()]);
        setShowProfile(true);
        setProfileMode(false);
      }
    },
    [profileMode, profilePoints2D, profilePoints3D]
  );

  const handleMarkerClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      if (!markerMode) return;
      e.stopPropagation();
      const point = e.point;
      const halfSize = TERRAIN_SIZE / 2;
      const nx = Math.max(0, Math.min(1, (point.x + halfSize) / TERRAIN_SIZE));
      const nz = Math.max(0, Math.min(1, (point.z + halfSize) / TERRAIN_SIZE));
      const height = getHeightAt(region, nx, nz);

      const count = markers.length + 1;
      setMarkerNameInput(`标记点 ${count}`);
      setPendingMarker({ nx, nz, height });
      setMarkerMode(false);

      setTimeout(() => {
        nameInputRef.current?.focus();
        nameInputRef.current?.select();
      }, 50);
    },
    [markerMode, region, markers.length]
  );

  const confirmAddMarker = () => {
    if (!pendingMarker) return;
    const name = markerNameInput.trim() || `标记点 ${markers.length + 1}`;
    const newMarker: Marker = {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      nx: pendingMarker.nx,
      nz: pendingMarker.nz,
      height: pendingMarker.height,
    };
    setMarkers((prev) => [...prev, newMarker]);
    setPendingMarker(null);
    setMarkerNameInput('');
  };

  const cancelAddMarker = () => {
    setPendingMarker(null);
    setMarkerNameInput('');
  };

  const jumpToMarker = (marker: Marker) => {
    setFocusedMarkerId(marker.id);
    setTargetMarker(marker);
    setTimeout(() => setTargetMarker(null), 700);
  };

  const deleteMarker = (id: string) => {
    setMarkers((prev) => prev.filter((m) => m.id !== id));
    if (focusedMarkerId === id) setFocusedMarkerId(null);
    if (editingMarkerId === id) setEditingMarkerId(null);
  };

  const startEditMarker = (marker: Marker) => {
    setEditingMarkerId(marker.id);
    setMarkerNameInput(marker.name);
    setTimeout(() => {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }, 50);
  };

  const confirmEditMarker = () => {
    if (!editingMarkerId) return;
    const name = markerNameInput.trim() || '未命名标记';
    setMarkers((prev) => prev.map((m) => (m.id === editingMarkerId ? { ...m, name } : m)));
    setEditingMarkerId(null);
    setMarkerNameInput('');
  };

  const cancelEditMarker = () => {
    setEditingMarkerId(null);
    setMarkerNameInput('');
  };

  const handleTerrainPointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const nativeEvent = e.nativeEvent as PointerEvent;

      const point = e.point;
      const halfSize = TERRAIN_SIZE / 2;
      const nx = (point.x + halfSize) / TERRAIN_SIZE;
      const nz = (point.z + halfSize) / TERRAIN_SIZE;
      if (region) {
        const lat = region.baseLat + (1 - nz) * 4 - 2;
        const lon = region.baseLon + nx * 6 - 3;
        const elev = Math.round(point.y * 8000 / (TERRAIN_SIZE * 0.45));
        const rect = canvasWrapRef.current?.getBoundingClientRect();
        const screenX = rect ? nativeEvent.clientX - rect.left : 0;
        const screenY = rect ? nativeEvent.clientY - rect.top : 0;
        setHoverInfo({ lat, lon, elev: Math.max(0, elev), screenX, screenY });
      }
    },
    [region]
  );

  const closeProfile = () => {
    setShowProfile(false);
    setProfilePoints2D([]);
    setProfilePoints3D(null);
  };

  const switchRegion = (id: string) => {
    setActiveRegion(id);
    closeProfile();
    setProfileMode(false);
    setMarkerMode(false);
    setMarkers([]);
    setFocusedMarkerId(null);
  };

  const enterProfileMode = () => {
    setProfileMode(true);
    setMarkerMode(false);
    setProfilePoints2D([]);
    setProfilePoints3D(null);
    setShowProfile(false);
  };

  const enterMarkerMode = () => {
    setMarkerMode(true);
    setProfileMode(false);
    setProfilePoints2D([]);
    setProfilePoints3D(null);
    setShowProfile(false);
  };

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <div ref={canvasWrapRef} style={{ width: '100%', height: '100%' }}>
        <Canvas
          camera={{ position: [15, 12, 15], fov: 50, near: 0.1, far: 200 }}
          style={{ background: '#0c1222', cursor: markerMode ? 'crosshair' : (profileMode ? 'crosshair' : 'default') }}
        >
          <ambientLight intensity={0.4} />
          <directionalLight position={[10, 15, 10]} intensity={1.2} castShadow />
          <directionalLight position={[-5, 8, -5]} intensity={0.3} color="#a5b4fc" />
          <pointLight position={[0, 20, 0]} intensity={0.3} color="#818cf8" />

          <Sky
            distance={450000}
            sunPosition={[100, 50, 100]}
            inclination={0.52}
            azimuth={0.25}
            rayleigh={0.5}
          />
          <Stars radius={100} depth={50} count={2000} factor={4} fade />

          <Terrain
            region={region}
            profilePoints={profilePoints3D}
            onPointerMove={() => {}}
            onPointerOut={() => setHoverInfo(null)}
          />

          <DataLayers region={region} activeLayers={activeLayers} layers={dataLayers} />

          <Markers
            markers={markers}
            visible={markersVisible}
            region={region}
            focusedMarkerId={focusedMarkerId}
            onMarkerClick={jumpToMarker}
          />

          {profileMode && (
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              position={[0, TERRAIN_SIZE * 0.25, 0]}
              onClick={handleProfileClick}
              onPointerMove={handleTerrainPointerMove}
              onPointerOut={() => setHoverInfo(null)}
              visible={false}
            >
              <planeGeometry args={[TERRAIN_SIZE * 2, TERRAIN_SIZE * 2]} />
              <meshBasicMaterial transparent opacity={0} />
            </mesh>
          )}

          {markerMode && (
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              position={[0, TERRAIN_SIZE * 0.25, 0]}
              onClick={handleMarkerClick}
              onPointerMove={handleTerrainPointerMove}
              onPointerOut={() => setHoverInfo(null)}
              visible={false}
            >
              <planeGeometry args={[TERRAIN_SIZE * 2, TERRAIN_SIZE * 2]} />
              <meshBasicMaterial transparent opacity={0} />
            </mesh>
          )}

          <OrbitControls
            ref={controlsRef}
            enablePan
            enableZoom
            enableRotate
            mouseButtons={{
              LEFT: THREE.MOUSE.ROTATE,
              MIDDLE: THREE.MOUSE.DOLLY,
              RIGHT: THREE.MOUSE.PAN,
            }}
            maxPolarAngle={Math.PI / 2.1}
            minDistance={5}
            maxDistance={50}
          />

          <CameraController targetMarker={targetMarker} controlsRef={controlsRef} />
        </Canvas>
      </div>

      <div className="ui-overlay">
        <div className="layer-panel">
          <h3>数据图层</h3>
          {dataLayers.map((layer) => (
            <div
              key={layer.id}
              className="layer-item"
              onClick={() => toggleLayer(layer.id)}
            >
              <div className={`layer-checkbox ${activeLayers.includes(layer.id) ? 'checked' : ''}`} />
              <span>{layer.name}</span>
            </div>
          ))}
        </div>

        <div className="region-panel">
          <h3>地貌区域</h3>
          {terrainRegions.map((r) => (
            <button
              key={r.id}
              className={`region-btn ${activeRegion === r.id ? 'active' : ''}`}
              onClick={() => switchRegion(r.id)}
            >
              {r.name}
            </button>
          ))}
          {region && <div className="region-info">{region.description}</div>}
        </div>

        <div className="markers-panel">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
            <h3 style={{ margin: 0 }}>标注列表</h3>
            <span style={{ fontSize: '11px', color: '#64748b' }}>{markers.length} 个</span>
          </div>
          {markers.length === 0 ? (
            <div style={{ fontSize: '12px', color: '#64748b', padding: '8px 0', textAlign: 'center' }}>
              点击工具栏"添加标注"在地表放置标记
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
              {markers.map((marker, idx) => {
                const { lat, lon } = getLatLon(region, marker.nx, marker.nz);
                const elev = Math.round(marker.height * 8000);
                const isEditing = editingMarkerId === marker.id;
                const isFocused = focusedMarkerId === marker.id;
                return (
                  <div
                    key={marker.id}
                    className={`marker-item ${isFocused ? 'focused' : ''}`}
                    onClick={(e) => {
                      if (!isEditing && !(e.target as HTMLElement).closest('.marker-actions')) {
                        jumpToMarker(marker);
                      }
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
                      <div style={{
                        width: '18px',
                        height: '18px',
                        borderRadius: '50%',
                        background: isFocused ? '#22d3ee' : '#ef4444',
                        color: '#fff',
                        fontSize: '10px',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        boxShadow: isFocused ? '0 0 8px rgba(34,211,238,0.6)' : '0 0 6px rgba(239,68,68,0.4)',
                      }}>
                        {idx + 1}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        {isEditing ? (
                          <input
                            ref={editInputRef}
                            type="text"
                            value={markerNameInput}
                            onChange={(e) => setMarkerNameInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') confirmEditMarker();
                              if (e.key === 'Escape') cancelEditMarker();
                            }}
                            onBlur={confirmEditMarker}
                            style={{
                              width: '100%',
                              padding: '3px 6px',
                              borderRadius: '4px',
                              border: '1px solid #6366f1',
                              background: '#1e293b',
                              color: '#f1f5f9',
                              fontSize: '12px',
                              outline: 'none',
                            }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        ) : (
                          <div style={{
                            fontSize: '13px',
                            fontWeight: 600,
                            color: isFocused ? '#22d3ee' : '#e2e8f0',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}>
                            {marker.name}
                          </div>
                        )}
                        <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>
                          {lat.toFixed(2)}°N · {elev}m
                        </div>
                      </div>
                    </div>
                    {!isEditing && (
                      <div className="marker-actions" style={{ display: 'flex', gap: '2px', flexShrink: 0 }}>
                        <button
                          title="重命名"
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditMarker(marker);
                          }}
                          style={{
                            width: '22px',
                            height: '22px',
                            borderRadius: '4px',
                            border: 'none',
                            background: 'transparent',
                            color: '#64748b',
                            cursor: 'pointer',
                            fontSize: '12px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.cssText += 'background:#334155;color:#e2e8f0')}
                          onMouseLeave={(e) => (e.currentTarget.style.cssText += 'background:transparent;color:#64748b')}
                        >
                          ✎
                        </button>
                        <button
                          title="删除"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteMarker(marker.id);
                          }}
                          style={{
                            width: '22px',
                            height: '22px',
                            borderRadius: '4px',
                            border: 'none',
                            background: 'transparent',
                            color: '#64748b',
                            cursor: 'pointer',
                            fontSize: '14px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.cssText += 'background:#7f1d1d;color:#fca5a5')}
                          onMouseLeave={(e) => (e.currentTarget.style.cssText += 'background:transparent;color:#64748b')}
                        >
                          ×
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="toolbar">
          <button
            className={`tool-btn ${profileMode ? 'active' : ''}`}
            onClick={profileMode ? () => setProfileMode(false) : enterProfileMode}
          >
            {profileMode ? '取消绘制' : '剖面工具'}
          </button>
          <button
            className={`tool-btn ${markerMode ? 'active' : ''}`}
            onClick={markerMode ? () => setMarkerMode(false) : enterMarkerMode}
          >
            {markerMode ? '取消标注' : '添加标注'}
          </button>
          {showProfile && (
            <button className="tool-btn" onClick={closeProfile}>
              清除剖面
            </button>
          )}
          {markers.length > 0 && (
            <button
              className="tool-btn"
              onClick={() => {
                setMarkers([]);
                setFocusedMarkerId(null);
              }}
            >
              清除标注
            </button>
          )}
        </div>

        {hoverInfo && (
          <div className="info-bar">
            <div className="info-item">
              <span className="info-label">纬度</span>
              <span className="info-value">{hoverInfo.lat.toFixed(4)}°</span>
            </div>
            <div className="info-item">
              <span className="info-label">经度</span>
              <span className="info-value">{hoverInfo.lon.toFixed(4)}°</span>
            </div>
            <div className="info-item">
              <span className="info-label">海拔</span>
              <span className="info-value">{hoverInfo.elev}m</span>
            </div>
          </div>
        )}

        {showProfile && profilePoints2D.length === 2 && (
          <ProfileTool
            region={region}
            points={profilePoints2D}
            onClose={closeProfile}
          />
        )}
      </div>

      {hoverInfo && (
        <div
          ref={tooltipRef}
          className="tooltip-3d"
          style={{
            display: 'block',
            left: hoverInfo.screenX + 16,
            top: hoverInfo.screenY - 8,
          }}
        >
          <div>{hoverInfo.lat.toFixed(4)}°N, {hoverInfo.lon.toFixed(4)}°E</div>
          <div>海拔: {hoverInfo.elev}m</div>
        </div>
      )}

      {pendingMarker && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            backdropFilter: 'blur(4px)',
          }}
          onClick={cancelAddMarker}
        >
          <div
            style={{
              background: 'linear-gradient(145deg, #1e293b, #0f172a)',
              border: '1px solid #334155',
              borderRadius: '12px',
              padding: '24px',
              minWidth: '340px',
              boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px 0', color: '#f1f5f9', fontSize: '16px' }}>添加标注点</h3>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '16px' }}>
              位置：{getLatLon(region, pendingMarker.nx, pendingMarker.nz).lat.toFixed(4)}°N,{' '}
              {getLatLon(region, pendingMarker.nx, pendingMarker.nz).lon.toFixed(4)}°E
              <br />
              海拔：{Math.round(pendingMarker.height * 8000)}m
            </div>
            <label style={{ display: 'block', fontSize: '12px', color: '#94a3b8', marginBottom: '6px' }}>
              标记名称
            </label>
            <input
              ref={nameInputRef}
              type="text"
              value={markerNameInput}
              onChange={(e) => setMarkerNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') confirmAddMarker();
                if (e.key === 'Escape') cancelAddMarker();
              }}
              placeholder="请输入标记名称"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid #334155',
                background: '#0f172a',
                color: '#f1f5f9',
                fontSize: '14px',
                outline: 'none',
                boxSizing: 'border-box',
                marginBottom: '16px',
              }}
            />
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                onClick={cancelAddMarker}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: '1px solid #334155',
                  background: 'transparent',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  fontSize: '13px',
                }}
              >
                取消
              </button>
              <button
                onClick={confirmAddMarker}
                style={{
                  padding: '8px 20px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: 600,
                  boxShadow: '0 4px 12px rgba(99,102,241,0.4)',
                }}
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
