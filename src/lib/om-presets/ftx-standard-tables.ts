/**
 * Flowtronex Standard Turf MPC O&M — official tables from attached book.
 * Titles and headers are editable in the builder (SectionMediaControls).
 * Seeded for MCI–PS via initialOmMedia().
 */

import { type SectionTable, newTableId, equalColWidths } from '@/lib/om-media';

function makeTable(
  title: string,
  headers: string[],
  rows: string[][],
  colWidths?: number[]
): SectionTable {
  return {
    id: newTableId(),
    title,
    headers,
    colWidths: colWidths && colWidths.length === headers.length ? colWidths : equalColWidths(headers.length),
    rows,
  };
}

/** Table 3-1 – MPC Start Up Operations (Section 3.1) */
export function createTable31StartUp(): SectionTable {
  return makeTable(
    'Table 3-1 – MPC Start Up Operations',
    ['NO.', 'STEP', 'NOTES'],
    [
      ['1', 'PREPARE the station for startup', ''],
      [
        '2',
        'DISABLE all pumps',
        'The System Control Switch must be in the OFF position. All Pump OFF/ON switches switched to the OFF Position.',
      ],
      [
        '3',
        'VERIFY all pump station piping and equipment are reassembled and all drain valves have been closed.',
        '',
      ],
      ['4', 'ADJUST Station Discharge Isolation Valve to 90% closed.', ''],
      [
        '5',
        'If Vertical Multi-Stage or End Suction Pump Station, ENSURE that the Suction Manifold is filled with water.',
        '',
      ],
      ['6', 'Slowly FILL station and the Irrigation Main Line', ''],
      ['7', 'TURN the System Control switch to the MANUAL position.', ''],
      [
        '8',
        'RUN the PM pump, or Main Pump, for short durations 2 or 3 times to check for leaks in the pump station piping.',
        '',
      ],
      ['9', 'POSITION the Low Discharge Safety switch to DISABLE.', ''],
      ['10', 'OPEN manifold discharge valve to 75% closed.', ''],
      ['11', 'TURN the SYSTEM CONTROL switch to the AUTO position.', ''],
      [
        '12',
        'POSITION VFD Bypass Switch to AUTO and turn one Main Pump switch to the ON position.',
        '',
      ],
      [
        '13',
        'ADJUST the Station Discharge Isolation Valve until the maximum fill flow rate is achieved.',
        '',
      ],
      [
        '14',
        'RUN system until only water, no air, is exiting each irrigation head.',
        '',
      ],
      [
        '15',
        'Once the main line is full and pressurized, CLOSE the station discharge manifold valve slowly in at least two (2) minute increments and ensure the station shuts down properly.',
        '',
      ],
      [
        '16',
        'VERIFY the pressure remains fairly constant and does not immediately drop.',
        '',
      ],
      ['17', 'ADJUST the discharge pressure to the desired station operating pressure.', ''],
      [
        '18',
        'VERIFY the pump starts again and pressurizes the main line to operating pressure.',
        '',
      ],
      [
        '19',
        'Manually FLUSH filters (if installed) before the station automatically shuts down.',
        '',
      ],
      ['20', 'Continue to OPERATE pumps as required', ''],
    ],
    [8, 52, 40]
  );
}

/** Table 3-2 – Door Switch Operation Description (Section 3.2) */
export function createTable32DoorSwitch(): SectionTable {
  return makeTable(
    'Table 3-2 – Door Switch Operation Description',
    ['Switch/Control', 'Positions', 'Function/Description', 'Notes'],
    [
      [
        'Main Disconnect Switch',
        '—',
        'Disconnects or applies electrical power to the control panel enclosure.',
        'Always disconnect before opening the enclosure door.',
      ],
      [
        'HMI Touch Screen Interface',
        '—',
        'Primary interface used to monitor and control all critical parameters of the pump station.',
        'See Section 3.5 for detailed screen descriptions.',
      ],
      [
        'VFD Keypad',
        '—',
        'Provides local access to operate and monitor the Variable Frequency Drive(s).',
        'There is one VFD Keypad per station.',
      ],
      [
        'PM Pump Switch',
        'OFF / ON',
        'Turns the PM (Pressure Maintenance) Pump ON or OFF.',
        'OFF = Pump will not operate. ON = Pump runs at full capacity.',
      ],
      [
        'P(X) Switches',
        'OFF / ON',
        'Enables or disables Pump 1 or Pump 2.',
        'Works together with the System Control Switch.',
      ],
      [
        'System Control Switch',
        'MANUAL / OFF / AUTO',
        'Selects the overall control mode for the main pumps.',
        'MANUAL = First selected pump is controlled by the VFD Manual Speed potentiometer. Other pumps start across-the-line (XL). OFF = No pumps will operate. AUTO = Pumps operate automatically based on system demand and PLC logic. Reference Electrical Schematics in Section 9.',
      ],
      [
        'Low Discharge Safety',
        'ENABLE / DISABLE',
        'Enables or disables the low discharge pressure safety shutdown and protects against breaks in the irrigation line, which causes extended operation of the pump station potentially leading to flooding.',
        'ENABLE (Normal) = Low pressure protection is active. DISABLE = Used during initial filling or system restart to prevent nuisance trips.',
      ],
      [
        'Station Fault Indicator Lamp & Push Button Switch',
        '—',
        'Indicates a station fault has occurred. The push button allows the operator to manually reset (clear) faults once the cause has been resolved.',
        'Faults must be reset by pushing the button unless the fault auto-resets. If the lamp stays on after resetting, the fault is still active and must be corrected before normal operation can continue.',
      ],
      [
        'VFD Bypass Switch',
        'AUTO / BYPASS',
        'Enables or disables (bypasses) the pump VFD.',
        'The SYSTEM CONTROL switch must be in the OFF position before switching to or from BYPASS mode. AUTO = Normal VFD operation. BYPASS = VFD is bypassed and pump runs across-the-line (XL).',
      ],
      [
        'Lake Fill Control',
        'MANUAL / OFF / AUTO',
        'Controls operation of the Lake Fill pump.',
        'MANUAL = Pump runs continuously while switch is in this position. OFF = Pump will not operate. AUTO = Pump operates automatically based on lake level sensors.',
      ],
      [
        'Filter Switch',
        'MANUAL / OFF / AUTO',
        'Controls automatic flushing of the filter / scanner filter.',
        'MANUAL = Allows manual flushing of the strainer. OFF = Prevents automatic flushing. AUTO = Strainer flushes automatically.',
      ],
      [
        'VFD Manual Speed Control Potentiometer',
        '—',
        'Manually adjusts the speed of the first pump when operating in Manual mode.',
        'Only active when the SYSTEM CONTROL switch is in the MANUAL position.',
      ],
      [
        'Maintenance Required Indicator (Blue Light)',
        '—',
        'Illuminates when the pump station requires routine maintenance.',
        'Refer to the HMI Maintenance Screen for details on required maintenance items.',
      ],
    ],
    [22, 14, 36, 28]
  );
}

/** Table 4-1 – Maintenance Schedule (Section 4.5) */
export function createTable41MaintenanceSchedule(): SectionTable {
  return makeTable(
    'Table 4-1 – Maintenance Schedule',
    ['Item', 'Description', 'Visual', 'Lube', '1 mo', '6 mo', '1 yr', '2 yr', '5 yr'],
    [
      ['1', 'Butterfly Valve', 'X', 'X', 'X', '', '', '', ''],
      ['2', 'Pressure Relief Valve', 'X', '', '', 'X', '', '', ''],
      ['3', 'Wafer Check Valve', 'X', '', 'X', '', '', '', ''],
      ['4', 'Vertical Turbine Pumps', 'X', '', 'X', '', '', '', ''],
      ['5', 'Electric Motor', 'X', 'X', 'X', '', '', '', ''],
      ['6', 'Pressure Transmitter', 'X', '', '', 'X', '', '', ''],
      ['7', 'Pressure Gauge', 'X', '', '', 'X', '', '', ''],
      ['8', 'Electromagnetic Meter', 'X', '', '', '', 'X', '', ''],
      ['9', 'Paddle Type Flowmeter', 'X', '', '', 'X', '', '', ''],
      ['10', 'Filter Switch', 'X', '', '', 'X', '', '', ''],
      ['11', 'Scanner Filter', 'X', '', 'X', '', '', '', ''],
      ['12', 'Pump / Motor', 'X', '', '', '', 'X', '', ''],
    ],
    [8, 28, 9, 9, 9, 9, 9, 9, 10]
  );
}

/** Table 4-2 – Maintenance Type Definitions (Section 4.5) */
export function createTable42MaintenanceTypeDefs(): SectionTable {
  return makeTable(
    'Table 4-2 – Maintenance Type Definitions',
    ['Maintenance Type', 'Descriptions'],
    [
      [
        'Visual',
        'Inspect each item for proper operation and leakage. If an item is not functioning correctly, repair or replace it as required. If leakage is observed, tighten the affected nuts and bolts to stop the leak. If the leak cannot be stopped, schedule maintenance for the affected item.',
      ],
      [
        'Electric Motors',
        'Lubricate electric motors every 6 months in accordance with the motor manufacturer’s requirements. Refer to Table 6 for lubrication intervals and bearing maintenance. Use only the grease or oil type recommended in Section 6 of this O&M Manual.',
      ],
      [
        'Pumps',
        'Lubricate per the pump/motor manufacturer’s requirements. Refer to Section 6 for lubrication intervals and bearing maintenance. Use only the grease or oil type recommended in Section 6 of this O&M Manual.',
      ],
      [
        'Wye Strainer',
        'Inspect for leakage and verify proper blowdown operation. These components require routine visual checks but do not require scheduled lubrication or internal maintenance under normal operating conditions.',
      ],
    ],
    [28, 72]
  );
}

/** Table 5-1 – Troubleshooting Common Faults (Section 5.1) */
export function createTable51Troubleshooting(): SectionTable {
  return makeTable(
    'Table 5-1 – Troubleshooting Common Faults',
    ['Indication', 'Possible Cause', 'Corrective Action'],
    [
      [
        'PM PUMP FAIL TO START',
        '1) Motor overcurrent\n2) Loss of feedback from contactor',
        '1) Check motor functionality then check and reset motor overload\n2) Verify contactor wiring\n3) After fault is identified and cleared turn pump switch off and press reset to clear pump fault',
      ],
      [
        'PUMP EXCESSIVE STARTS IN 1 HOUR',
        '1) Excessive off and on cycles within an hour',
        '1) Adjust pressure and time start/stop settings',
      ],
      [
        'PUMP FAILED TO START',
        '1) Motor overcurrent\n2) Loss of feedback from contactor',
        '1) Check motor functionality then check and reset motor overload\n2) Verify contactor wiring\n3) After fault is identified and cleared turn pump switch off and press reset to clear pump fault',
      ],
      [
        'PUMP FAILED TO STOP',
        '1) Contactor failure',
        '1) Verify contactor and auxiliary contact functionality\n2) After fault is identified and cleared turn pump switch off and press reset to clear pump fault',
      ],
      [
        'PM PUMP FEEDBACK FAILURE INDIVIDUAL PUMP FAULT',
        '1) Motor over current\n2) Loss of feedback from contactor',
        '1) Check motor functionality then check and reset motor overload\n2) Verify contactor wiring\n3) After fault is identified and cleared turn pump switch off and press reset to clear pump fault',
      ],
      [
        'PM PUMP HIGH TEMP FAULT',
        '1) Pump water temperature too high\n2) High pump temperature switch failure',
        '1) Verify flow thru pump\n2) Verify temperature switch functionality\n3) After fault is identified and cleared turn pump switch off and press reset to clear pump fault',
      ],
      [
        'PUMP FEEDBACK RUN FAILURE INDIVIDUAL PUMP FAULT',
        '1) Motor overcurrent\n2) Loss of feedback from contactor',
        '1) Check motor functionality then check and reset motor overload\n2) Verify contactor wiring\n3) After fault is identified and cleared turn pump switch off and press reset to clear pump fault',
      ],
      [
        'PUMP EXCESSIVE STARTS',
        '1) Excessive off and on cycles within an hour',
        '1) Adjust pressure and time start/stop settings',
      ],
      [
        'PUMP VFD FAULT',
        '1) Pump/Motor failure',
        '1) Check motor functionality then check and reset motor overload\n2) Verify contactor wiring\n3) After fault is identified and cleared turn pump switch off and press reset to clear pump fault',
      ],
      [
        'VFD FAULTED',
        '1) VFD faulted',
        '1) Check drive fault message on drive keypad\n2) Record alarm message and number\n3) Clear fault on drive by pressing reset on drive keypad\n4) Press station Fault/Reset switch to reset fault',
      ],
    ],
    [28, 28, 44]
  );
}

/** All standard FTX tables keyed by section field id. */
export function createAllFtxStandardTables(): Record<string, SectionTable[]> {
  return {
    s3_1: [createTable31StartUp()],
    s3_2: [createTable32DoorSwitch()],
    s4_5: [createTable41MaintenanceSchedule(), createTable42MaintenanceTypeDefs()],
    s5_1: [createTable51Troubleshooting()],
  };
}
