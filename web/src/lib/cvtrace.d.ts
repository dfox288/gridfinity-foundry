// Types for cvtrace.js (the photo trace pipeline from makerlab gridfinity-bins/web/trace/, taken as it is): importing
// it sets window.CvTrace.
export {};

type P = [number, number];
type CV = unknown;
type Mat = { delete(): void; rows: number; cols: number; data: Uint8Array };

export interface Thing { contour: P[]; area_mm2: number; core: number; touches: boolean }

export interface CvTraceApi {
  PXMM: number;
  A4: [number, number];
  findSheet(cv: CV, img: ImageData): { corners: P[]; found: boolean; why?: string };
  refineCorners(img: ImageData, corners: P[], mc?: Uint8Array): { corners: P[]; refined: boolean };
  minChannel(img: ImageData): Uint8Array;
  sheetChecks(img: ImageData, corners: P[]): string[];
  warpSheet(cv: CV, img: ImageData, corners: P[]): { mat: Mat; W: number; H: number; landscape: boolean };
  contrastMap(cv: CV, warped: Mat): unknown;
  findThings(cv: CV, warped: Mat, opts: { threshold: number; contrast: unknown }): Thing[];
  outlines(cv: CV, thing: Thing, clearance: number): { traced: P[]; pocket: P[] };
  minRect(p: P[]): { l: number; w: number; angle: number };
  orderCorners(p: P[]): P[];
  parallaxMm(h: number, r: number, camH: number): number;
}

declare global {
  interface Window {
    CvTrace?: CvTraceApi;
    cv?: unknown;
  }
}
