import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { geometry, parseStl } from "../lib/stl";
import { lidFlipped, lidZ, type Lid } from "../lib/lids";

const cache = new Map<string, Promise<THREE.BufferGeometry>>();

export function loadBin(file: string): Promise<THREE.BufferGeometry> {
  let p = cache.get(file);
  if (!p) {
    p = fetch(`/files/bins/${file}`)
      .then((r) => {
        if (!r.ok) throw new Error(`${file}: ${r.status}`);
        return r.arrayBuffer();
      })
      .then((b) => geometry(parseStl(b)));
    p.catch(() => cache.delete(file));   // a miss is asked again next time (a traced shape may be made meanwhile)
    cache.set(file, p);
  }
  return p;
}

export function useBinGeometry(file: string | null) {
  const [geo, setGeo] = useState<THREE.BufferGeometry | null>(null);
  useEffect(() => {
    let live = true;
    setGeo(null);
    if (file) loadBin(file).then((g) => live && setGeo(g)).catch(() => {});
    return () => {
      live = false;
    };
  }, [file]);
  return geo;
}

// A lid seated on its bin (inside the bin's group, so it moves and turns with it): the file is in print orientation, a
// flat lid turned over; its ring goes LID_BOTTOM under the bin's top
function LidMesh({ file, lid, binTop, color, faded, emissive, emissiveIntensity }: {
  file: string;
  lid: Lid;
  binTop: number;
  color: string;
  faded?: boolean;
  emissive: string;
  emissiveIntensity: number;
}) {
  const geo = useBinGeometry(file);
  const c = useMemo(() => "#" + new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.15).getHexString(), [color]);
  if (!geo?.boundingBox) return null;
  const flip = lidFlipped(lid);
  return (
    <mesh geometry={geo} position={[0, 0, lidZ(binTop, lid, geo.boundingBox.min.z, geo.boundingBox.max.z)]} rotation={[flip ? Math.PI : 0, 0, 0]}
      castShadow={!faded} receiveShadow raycast={faded ? () => null : undefined} userData={{ lid: file }}>
      <meshStandardMaterial color={c} roughness={0.5} metalness={0.04} transparent={faded} opacity={faded ? 0.16 : 1} depthWrite={!faded}
        emissive={emissive} emissiveIntensity={emissiveIntensity} />
    </mesh>
  );
}

// A bin standing on the plate. `at` is its centre on the plate top; it drops in when it first appears. `lid`: the lid on
// it, drawn seated
export function BinMesh({ file, at, rot, color, lid, selected, hovered, faded, ghost, valid = true, onPointerDown, onClick, onDoubleClick, onPointerOver, onPointerOut, onContextMenu }: {
  file: string;
  lid?: { file: string; lid: Lid };
  at: THREE.Vector3;
  rot: 0 | 1;
  color: string;
  selected?: boolean;
  hovered?: boolean;
  faded?: boolean;    // a bin of a layer above the one being edited: see-through
  ghost?: boolean;
  valid?: boolean;
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onDoubleClick?: (e: ThreeEvent<MouseEvent>) => void;
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void;
  onContextMenu?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const geo = useBinGeometry(file);
  const ref = useRef<THREE.Group>(null);
  const pos = useRef(at.clone().add(new THREE.Vector3(0, 0, ghost ? 0 : 60)));
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * (ghost ? 30 : 9));
    pos.current.lerp(at, k);
    ref.current?.position.copy(pos.current);
  });
  const c = ghost ? (valid ? "#4ade80" : "#f87171") : color;
  return (
    <group ref={ref} rotation={[0, 0, rot ? Math.PI / 2 : 0]} onPointerDown={onPointerDown} onClick={onClick} onDoubleClick={onDoubleClick} onPointerOver={onPointerOver} onPointerOut={onPointerOut} onContextMenu={onContextMenu}>
      {geo ? (
        <mesh geometry={geo} castShadow={!ghost && !faded} receiveShadow={!ghost} raycast={faded ? () => null : undefined}>
          <meshStandardMaterial
            color={c}
            roughness={0.5}
            metalness={0.04}
            transparent={ghost || faded}
            opacity={ghost ? 0.45 : faded ? 0.16 : 1}
            depthWrite={!ghost && !faded}
            emissive={selected || hovered ? "#ffffff" : c}
            emissiveIntensity={selected ? 0.18 : hovered ? 0.09 : ghost ? 0.35 : 0}
          />
        </mesh>
      ) : null}
      {geo?.boundingBox && lid && !ghost && (
        <LidMesh file={lid.file} lid={lid.lid} binTop={geo.boundingBox.max.z} color={c} faded={faded}
          emissive={selected || hovered ? "#ffffff" : c} emissiveIntensity={selected ? 0.18 : hovered ? 0.09 : 0} />
      )}
    </group>
  );
}
