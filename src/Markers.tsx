import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { Marker, TerrainRegion, getLatLon } from './terrainData';
import { TERRAIN_SIZE } from './Terrain';

interface MarkersProps {
  markers: Marker[];
  visible: boolean;
  region: TerrainRegion;
  onMarkerClick?: (marker: Marker) => void;
  focusedMarkerId?: string | null;
}

export default function Markers({ markers, visible, region, onMarkerClick, focusedMarkerId }: MarkersProps) {
  if (!visible) return null;

  const halfSize = TERRAIN_SIZE / 2;
  const maxHeight = TERRAIN_SIZE * 0.45;

  return (
    <group>
      {markers.map((marker) => {
        const worldX = (marker.nx - 0.5) * TERRAIN_SIZE;
        const worldZ = (marker.nz - 0.5) * TERRAIN_SIZE;
        const worldY = marker.height * maxHeight + 0.3;
        const { lat, lon } = getLatLon(region, marker.nx, marker.nz);
        const isFocused = focusedMarkerId === marker.id;

        return (
          <group key={marker.id} position={[worldX, worldY, worldZ]}>
            <mesh
              onClick={(e) => {
                e.stopPropagation();
                onMarkerClick?.(marker);
              }}
            >
              <sphereGeometry args={[isFocused ? 0.28 : 0.2, 16, 16]} />
              <meshStandardMaterial
                color={isFocused ? '#22d3ee' : '#ef4444'}
                emissive={isFocused ? '#22d3ee' : '#ef4444'}
                emissiveIntensity={isFocused ? 0.8 : 0.4}
              />
            </mesh>

            <mesh position={[0, -worldY + 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[isFocused ? 0.35 : 0.25, isFocused ? 0.5 : 0.38, 32]} />
              <meshBasicMaterial
                color={isFocused ? '#22d3ee' : '#ef4444'}
                transparent
                opacity={isFocused ? 0.6 : 0.35}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>

            <Html
              position={[0, 0.7, 0]}
              center
              distanceFactor={8}
              style={{ pointerEvents: 'none' }}
            >
              <div
                style={{
                  background: isFocused ? 'rgba(34, 211, 238, 0.95)' : 'rgba(239, 68, 68, 0.92)',
                  color: '#fff',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                  border: isFocused ? '2px solid #fff' : '1px solid rgba(255,255,255,0.3)',
                  transform: 'translateY(-4px)',
                }}
              >
                {marker.name}
              </div>
            </Html>

            <Html
              position={[0, 0.35, 0]}
              center
              distanceFactor={12}
              style={{ pointerEvents: 'none' }}
            >
              <div
                style={{
                  background: 'rgba(15, 23, 42, 0.78)',
                  color: '#94a3b8',
                  padding: '2px 6px',
                  borderRadius: '4px',
                  fontSize: '10px',
                  whiteSpace: 'nowrap',
                  lineHeight: 1.4,
                }}
              >
                {lat.toFixed(3)}°N, {lon.toFixed(3)}°E
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}
