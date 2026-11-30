import { rgbToLab, type Lab, type RGB } from '../color/convert';
import dmcData from '../../data/dmc.json';

export interface Thread {
  brand: string;
  code: string;
  name: string;
  rgb: RGB;
  lab: Lab;
}

export interface RawThread {
  code: string;
  name: string;
  rgb: number[];
}

export function makeThreads(brand: string, raw: readonly RawThread[]): Thread[] {
  return raw.map((t) => {
    const rgb: RGB = [t.rgb[0], t.rgb[1], t.rgb[2]];
    return { brand, code: t.code, name: t.name, rgb, lab: rgbToLab(...rgb) };
  });
}

export const DMC: readonly Thread[] = makeThreads('DMC', dmcData);

const dmcByCode = new Map(DMC.map((t) => [t.code, t]));
export function findDmc(code: string): Thread | undefined {
  return dmcByCode.get(code);
}
