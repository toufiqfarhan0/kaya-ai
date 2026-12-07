"use client";

import React, { useEffect, useRef, useState } from "react";
import { Box, Layers, Loader2, RotateCcw, Upload } from "lucide-react";
import type * as ThreeTypes from "three";
import { getProjectBimUrl, inspectBimModel } from "@/lib/api";
import type { BimInspectResult } from "@/lib/types";

interface Props {
  projectId: string;
}

export function SiteBimViewer({ projectId }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const [statusNote, setStatusNote] = useState<string>("Loading IFC4 BIM model…");
  const [meta, setMeta] = useState<BimInspectResult | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const customBufferRef = useRef<Uint8Array | null>(null);
  const uploadedNameRef = useRef<string | null>(null);
  const projectIdRef = useRef<string>(projectId);
  const inspectSeqRef = useRef(0);

  useEffect(() => {
    projectIdRef.current = projectId;
    inspectSeqRef.current += 1;
    customBufferRef.current = null;
    uploadedNameRef.current = null;
    setUploadedName(null);
    setMeta(null);
    setInspectError(null);
    setInspecting(false);
  }, [projectId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let resizeObs: ResizeObserver | null = null;
    let cleanupGpu: (() => void) | null = null;
    const abortCtrl = new AbortController();

    async function bootViewer() {
      const label = uploadedNameRef.current;
      setStatus("loading");
      setStatusNote(label ? `Loading ${label}…` : `Generating IFC4 model for ${projectId}…`);

      let ifcApi: { Dispose: () => void; IsModelOpen: (id: number) => boolean; CloseModel: (id: number) => void } | null = null;
      let modelID = -1;
      try {
        // Quick WebGL capability guard so JSDOM & software-headless environments degrade cleanly
        const testCanvas = document.createElement("canvas");
        const gl =
          testCanvas.getContext("webgl2") ?? testCanvas.getContext("webgl") ?? testCanvas.getContext("experimental-webgl");
        if (!gl) {
          if (!disposed) {
            setStatus("fallback");
            setStatusNote("WebGL is disabled in this browser context; switch to 3D Isometric above or upload an .ifc to inspect metadata.");
          }
          return;
        }

        const [WebIFC, THREE, { OrbitControls }] = await Promise.all([
          import("web-ifc"),
          import("three"),
          import("three/examples/jsm/controls/OrbitControls.js"),
        ]);
        if (disposed || !container) return;

        let bytes = customBufferRef.current;
        if (!bytes) {
          const resp = await fetch(getProjectBimUrl(projectId), {
            cache: "no-store",
            signal: abortCtrl.signal,
          });
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status} loading BIM model`);
          }
          bytes = new Uint8Array(await resp.arrayBuffer());
        }
        if (disposed) return;

        const api = new WebIFC.IfcAPI();
        ifcApi = api;
        api.SetWasmPath("/wasm/", true);
        await api.Init(undefined, true);
        if (disposed) return;

        modelID = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: true });
        if (modelID < 0) {
          throw new Error("Could not decode IFC STEP geometry");
        }

        const width = Math.max(container.clientWidth || 320, 220);
        const height = Math.max(container.clientHeight || 340, 260);
        const scene = new THREE.Scene();
        scene.background = new THREE.Color("#18181B");

        const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
        const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" });
        renderer.setSize(width, height);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        container.innerHTML = "";
        container.appendChild(renderer.domElement);

        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;

        const ambient = new THREE.AmbientLight(0xffffff, 0.85);
        const sun = new THREE.DirectionalLight(0xffffff, 1.15);
        sun.position.set(22, 36, 28);
        const fill = new THREE.DirectionalLight(0xfff1e6, 0.45);
        fill.position.set(-18, 16, -20);
        scene.add(ambient, sun, fill);

        const modelGroup = new THREE.Group();
        const geometries: ThreeTypes.BufferGeometry[] = [];
        const materials: ThreeTypes.Material[] = [];

        try {
          api.StreamAllMeshes(modelID, (flatMesh) => {
            const count = flatMesh.geometries.size();
            for (let i = 0; i < count; i++) {
              const placed = flatMesh.geometries.get(i);
              if (placed.geomType !== WebIFC.GEOM_TRIANGLES) continue;
              const geom = api.GetGeometry(modelID, placed.geometryExpressID);
              try {
                const rawVerts = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
                const rawIndices = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
                if (rawVerts.length === 0 || rawIndices.length === 0) continue;

                const vertCount = rawVerts.length / 6;
                const posArr = new Float32Array(vertCount * 3);
                const normArr = new Float32Array(vertCount * 3);
                for (let v = 0; v < vertCount; v++) {
                  const s = v * 6;
                  const d = v * 3;
                  posArr[d] = rawVerts[s] ?? 0;
                  posArr[d + 1] = rawVerts[s + 1] ?? 0;
                  posArr[d + 2] = rawVerts[s + 2] ?? 0;
                  normArr[d] = rawVerts[s + 3] ?? 0;
                  normArr[d + 1] = rawVerts[s + 4] ?? 1;
                  normArr[d + 2] = rawVerts[s + 5] ?? 0;
                }
                const bufGeom = new THREE.BufferGeometry();
                bufGeom.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
                bufGeom.setAttribute("normal", new THREE.BufferAttribute(normArr, 3));
                bufGeom.setIndex(new THREE.BufferAttribute(new Uint32Array(rawIndices), 1));
                geometries.push(bufGeom);

                const col = placed.color;
                const opacity = col?.w > 0 && col.w <= 1 ? col.w : 1;
                const mat = new THREE.MeshStandardMaterial({
                  color: placed.hasColor ? new THREE.Color(col.x, col.y, col.z) : new THREE.Color("#C7BFB3"),
                  roughness: 0.55,
                  metalness: 0.12,
                  transparent: opacity < 0.99,
                  opacity,
                  side: THREE.DoubleSide,
                });
                materials.push(mat);

                const mesh = new THREE.Mesh(bufGeom, mat);
                mesh.matrix.fromArray(placed.flatTransformation);
                mesh.matrixAutoUpdate = false;
                const edges = new THREE.EdgesGeometry(bufGeom);
                const lineMat = new THREE.LineBasicMaterial({
                  color: placed.hasColor ? 0xffffff : 0xf06a3d,
                  transparent: true,
                  opacity: 0.55,
                });
                materials.push(lineMat);
                geometries.push(edges);
                const wire = new THREE.LineSegments(edges, lineMat);
                mesh.add(wire);
                modelGroup.add(mesh);
              } finally {
                if (typeof (geom as { delete?: () => void }).delete === "function") {
                  geom.delete();
                }
              }
            }
          });
        } finally {
          if (api.IsModelOpen(modelID)) {
            api.CloseModel(modelID);
          }
          api.Dispose();
          ifcApi = null;
        }

        scene.add(modelGroup);
        const box = new THREE.Box3().setFromObject(modelGroup);
        const center = !box.isEmpty() ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3(0, 4, 0);
        const size = !box.isEmpty() ? box.getSize(new THREE.Vector3()) : new THREE.Vector3(24, 14, 16);
        const radius = Math.max(size.length(), 10);

        const gridSize = Math.max(40, Math.ceil(radius * 1.8));
        const grid = new THREE.GridHelper(gridSize, 28, 0x4b4943, 0x262522);
        grid.position.set(center.x, Math.min(0, box.min.y), center.z);
        scene.add(grid);

        camera.near = Math.max(0.05, radius * 0.002);
        camera.far = Math.max(5000, radius * 25);
        camera.position.set(center.x + radius * 0.72, center.y + radius * 0.56, center.z + radius * 0.78);
        camera.updateProjectionMatrix();
        controls.target.copy(center);
        controls.update();

        const tick = () => {
          if (disposed) return;
          controls.update();
          renderer.render(scene, camera);
          rafId = window.requestAnimationFrame(tick);
        };
        rafId = window.requestAnimationFrame(tick);

        if (typeof ResizeObserver !== "undefined") {
          resizeObs = new ResizeObserver(() => {
            if (!container || disposed) return;
            const w = Math.max(container.clientWidth || 320, 220);
            const h = Math.max(container.clientHeight || 280, 220);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
          });
          resizeObs.observe(container);
        }

        cleanupGpu = () => {
          window.cancelAnimationFrame(rafId);
          resizeObs?.disconnect();
          controls.dispose();
          grid.dispose();
          for (const g of geometries) g.dispose();
          for (const m of materials) m.dispose();
          renderer.dispose();
        };

        if (!disposed) {
          setStatus("ready");
          setStatusNote(label ? `Loaded uploaded BIM (${label})` : `IFC4 Live Model · ${projectId}`);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (!disposed) {
          setStatus("fallback");
          setStatusNote(
            err instanceof Error
              ? `BIM WebGL viewer unavailable (${err.message}); metadata & 3D Isometric view remain active.`
              : "BIM WebGL viewer unavailable; switch to 3D Isometric view."
          );
        }
      } finally {
        if (ifcApi) {
          try {
            if (modelID >= 0 && ifcApi.IsModelOpen(modelID)) {
              ifcApi.CloseModel(modelID);
            }
            ifcApi.Dispose();
          } catch {
            // Ignore WASM teardown failure
          }
        }
      }
    }

    void bootViewer();

    return () => {
      disposed = true;
      abortCtrl.abort();
      window.cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      cleanupGpu?.();
      if (container) {
        container.innerHTML = "";
      }
    };
  }, [projectId, reloadNonce]);

  async function handleUploadIfc(file: File) {
    const startProject = projectIdRef.current;
    const seq = ++inspectSeqRef.current;
    setInspectError(null);
    setInspecting(true);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      if (projectIdRef.current !== startProject || seq !== inspectSeqRef.current) return;
      customBufferRef.current = buf;
      uploadedNameRef.current = file.name;
      setUploadedName(file.name);
      setReloadNonce((n) => n + 1);
      const parsed = await inspectBimModel(file);
      if (projectIdRef.current !== startProject || seq !== inspectSeqRef.current) return;
      setMeta(parsed);
    } catch (err) {
      if (projectIdRef.current !== startProject || seq !== inspectSeqRef.current) return;
      setInspectError(err instanceof Error ? err.message : "Could not inspect uploaded IFC metadata.");
    } finally {
      if (seq === inspectSeqRef.current) {
        setInspecting(false);
      }
    }
  }

  return (
    <div className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Box className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-semibold text-sl-ink">Real 3D BIM Viewer</span>
          <span className="text-sl-mute truncate">{uploadedName ? `${uploadedName} · ${statusNote}` : statusNote}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="min-h-[36px] px-2.5 py-1 co-btn-card inline-flex items-center gap-1.5 text-xs font-medium text-sl-ink cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)]">
            <Upload className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
            <span>Load .ifc BIM</span>
            <input
              type="file"
              accept=".ifc"
              disabled={inspecting || status === "loading"}
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.currentTarget.value = "";
                if (f) void handleUploadIfc(f);
              }}
            />
          </label>
          <button
            type="button"
            disabled={inspecting}
            onClick={() => {
              inspectSeqRef.current += 1;
              customBufferRef.current = null;
              uploadedNameRef.current = null;
              setUploadedName(null);
              setMeta(null);
              setInspectError(null);
              setInspecting(false);
              setReloadNonce((n) => n + 1);
            }}
            className="min-h-[36px] px-2.5 py-1 co-btn-card inline-flex items-center gap-1 text-xs font-medium text-sl-ink disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Reset IFC</span>
          </button>
        </div>
      </div>

      {inspectError && (
        <p role="alert" className="text-xs font-medium text-sl-hold">
          {inspectError}
        </p>
      )}

      <div className="relative rounded-inner border border-sl-hairline-strong bg-[#18181B] overflow-hidden min-h-[300px] sm:min-h-[360px]">
        <div ref={containerRef} className="w-full h-[300px] sm:h-[360px]" />
        {status === "loading" && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-[#18181B]/80 text-white text-xs">
            <Loader2 className="w-4 h-4 animate-spin text-sl-brand-bright" aria-hidden="true" />
            <span>{statusNote}</span>
          </div>
        )}
        {status === "fallback" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-xs text-white/90 gap-2">
            <Layers className="w-5 h-5 text-sl-brand-bright" aria-hidden="true" />
            <p className="max-w-[52ch] leading-relaxed">{statusNote}</p>
            <a
              href={getProjectBimUrl(projectId)}
              download={`${projectId}.ifc`}
              className="mt-1 inline-flex items-center gap-1.5 rounded-stock border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
            >
              Download generated {projectId}.ifc
            </a>
          </div>
        )}
      </div>

      {meta && (
        <div className="rounded-inner border border-sl-hairline bg-sl-recessed p-3 text-xs space-y-1.5">
          <div className="font-semibold text-sl-ink">
            {meta.building} · {meta.schema} ({meta.storeys.length} storeys · {meta.space_count} spaces ·{" "}
            {meta.equipment_count} MEP elements)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {meta.equipment.slice(0, 8).map((eq) => (
              <span
                key={eq.global_id}
                className="rounded-stock border border-sl-hairline bg-sl-surface px-2 py-0.5 text-sl-secondary tabular-figures"
              >
                {eq.ifc_class}: {eq.name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
