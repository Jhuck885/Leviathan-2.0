/** FTX REVB standard verbiage — Section 3 Operation and Alarms */
export const FTX_VERB_SEC3: Record<string, string> = {
  s3_1:
    'Below are the recommended procedures for starting or restarting the Pump Station with empty manifolds. Limit the flow rate throughout the Start-Up procedure to prevent damage to the system.\n\nFollow the station-specific start-up sequence on the HMI and in the electrical schematics. Verify correct rotation, pressure setpoints, and that all safety devices are enabled before placing the station in automatic operation.',
  s3_2:
    'The enclosure door switch is a safety interlock. Opening the control panel door while the station is energized may remove run permission or trigger a fault, depending on panel configuration. Do not defeat the door switch. Only qualified technicians should work inside the energized panel, following lockout/tagout and arc-flash procedures.',
  s3_3:
    'Common alarms include low discharge pressure, high discharge pressure, low inlet level, motor overload, VFD fault, phase failure, and filter differential high. Acknowledge and investigate alarms on the HMI. Do not repeatedly reset a fault without correcting the underlying cause. Refer to Section 5 for troubleshooting guidance.',
  s3_4:
    'Typical pump sequencing is controlled by the PLC based on system demand, pressure, and operator settings. Lead, lag, and jockey (or PM) pumps start and stop according to the programmed sequence. Manual mode allows operator control of individual pumps subject to safety interlocks. Refer to the HMI Pump Sequence screens for setpoints.',
};
