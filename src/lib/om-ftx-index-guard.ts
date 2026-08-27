const WET_ROW_MARKERS = [
  'VALVES AND ACTUATORS',
  'CARTRIDGE / BAG FILTERS',
  'CONDUCTIVITY / WATER QUALITY SENSORS',
  'PROCESS / MECHANICAL DRAWINGS',
  'HIGH PRESSURE PUMP DATA',
  'ENERGY RECOVERY TURBOCHARGER DATA',
];

export function tableLooksLikeWetIndex(rows: string[][] | undefined): boolean {
  const blob = (rows || [])
    .map((r) => (r || []).join(' '))
    .join('\n')
    .toUpperCase();
  return WET_ROW_MARKERS.some((m) => blob.includes(m));
}
