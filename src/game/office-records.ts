/**
 * Training mode (this fork): the office's records on the original's hills, as two workstations kept them
 * (December 2026). The line to beat is the better of the two. Keyed by the original's hill number.
 */
const OFFICE_RECORDS: Readonly<Record<number, readonly [number, number]>> = {
  1: [111.24, 112.75], // Finlandia K105
  2: [190.74, 195.52], // Szwajcaria K170
  3: [150.32, 150.32], // Czechy K135
  4: [249.39, 254.82], // Bialorus K220
  5: [79.79, 80.82], // Austria K70
  6: [151.82, 153.71], // USA K130
  7: [179.61, 179.61], // Lotwa K165
  8: [88.52, 89.53], // Polska K80
  9: [228.89, 230.63], // Japonia K210
  10: [118.94, 121.34], // Belgia K95
  11: [205.45, 206.4], // Islandia K190
  12: [57.81, 57.91], // Anglia K50
  13: [129.97, 130.87], // Niemcy K120
  14: [170.99, 176.07], // Estonia K155
  15: [99.03, 98.55], // Norwegia K90
  16: [284.9, 281.53], // Australia K240
  17: [135.19, 134.75], // Irlandia K125
  18: [66.37, 68.36], // Ukraina K60
  19: [203.78, 210.34], // Wegry K180
  20: [155.75, 159.08], // Szwecja K140
  21: [250.58, 250.58], // Wlochy K230
  22: [84.82, 87.63], // Dania K75
  23: [121.44, 127.03], // Slowacja K110
  24: [194.67, 198.84], // Kanada K185
  25: [155.3, 159.71], // Litwa K145
  26: [97.81, 100.24], // Kazachstan K85
  27: [227.55, 236.32], // Chiny K205
  28: [173.71, 172.75], // Francja K160
  29: [114.59, 118.85], // Holandia K100
  30: [221.36, 223.53], // Rosja K200
  31: [163.21, 168.77], // Korea K150
  32: [274.11, 279.97], // Slowenia K250
  33: [125.39, 130.05], // Zakopane 1 K120
  34: [71.62, 74.56], // Zakopane 2 K65
  35: [86.46, 93.88], // Karpacz K85
  36: [112.99, 114.31], // Wisla K105
  37: [95.7, 94.92], // Szczyrk K85
};

const ORIGINAL_ID = /^original-(\d+)$/u;

/** The office record of a hill (the better workstation's), in metres; null for a hill without one. */
export function officeRecordM(hillId: string): number | null {
  const n = ORIGINAL_ID.exec(hillId)?.[1];
  const pair = n === undefined ? undefined : OFFICE_RECORDS[Number(n)];
  return pair === undefined ? null : Math.max(pair[0], pair[1]);
}
