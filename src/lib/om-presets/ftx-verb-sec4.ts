/** FTX standard verbiage — Section 4 from attached Standard Turf MPC book. */
export const FTX_VERB_SEC4: Record<string, string> = {
  s4_1:
    'The control panel is designed to provide years of service with little or no maintenance. The most important item is to keep the panel clean and dry. Periodically inspect terminals for tightness, signs of overheating, and corrosion. Do not use the panel interior for storage. Follow the electrical schematics when replacing components. Only qualified electricians shall service the panel.',
  s4_2:
    'Lubricate motors per the motor manufacturer instructions and nameplate data. Do not over-grease. Record lubrication dates in the maintenance log. Refer to Section 6 motor cutsheets for grease type and interval.',
  s4_3:
    'Inspect packing glands and mechanical seals for leakage. Adjust packing per manufacturer instructions; a slight controlled leak is often required for packing. Replace seals when leakage becomes excessive or as scheduled in the maintenance plan. Refer to Section 6 pump cutsheets.',
  s4_4:
    'During operation, listen for unusual noise and observe vibration, leaks, and temperature. Investigate abnormal conditions promptly. Record observations in the maintenance log.',
  s4_5:
    'Winterizing protects the station from freeze damage. Drain water from pumps, piping, filters, and instrumentation that can freeze. Follow project-specific winterization steps and the component manufacturer instructions. Do not leave standing water in the system where freezing is possible.\n\nUse Table 4-1 – Maintenance Schedule and Table 4-2 – Maintenance Type Definitions.',
  s4_6:
    'Automatic filter backwash is controlled by the PLC based on differential pressure and/or timed intervals. Verify that backwash valves operate correctly and that drain piping is clear. Refer to the HMI Station Filters screens for setpoints and status.',
  s4_7:
    'Manual filter backwash may be initiated from the HMI or local Filter Switch when automatic backwash is disabled or for maintenance. Ensure discharge is routed to an approved location. Return the filter system to automatic mode after manual cleaning is complete.',
};
