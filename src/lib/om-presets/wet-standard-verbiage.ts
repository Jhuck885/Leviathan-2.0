/**
 * WET (MCI–TRT) O&M standard verbiage — SWRO Turbo REV B.
 * Pre-fills builder fields; every field remains fully editable / clearable.
 * HMI plates (4.1.2) stay user-owned — no hard-coded screenshots.
 */

const PACK_NOTE =
  'Manufacturer and component documentation for this section is provided as an attached PDF pack. ' +
  'Merge the section PDF in Adobe Acrobat after generating the Leviathan body. ' +
  'On the internal Windows host, packs will merge automatically from disk storage.';

export const WET_STANDARD_VERBIAGE: Record<string, string> = {
  // —— 1 Introduction ——
  s1_1:
    'This manual provides information about the operation and maintenance of Reverse Osmosis (RO) water purification systems designed and built by Water Equipment Technologies (WET), a division of Motor Controls Incorporated (MCI). Use this manual with the component manufacturers\' documentation for comprehensive and accurate information about the operation and maintenance of this RO system. All trademarks, service marks, and trade names used in this document are the property of their respective owners.\n\n' +
    'MCI WET wants your complete satisfaction with our products and services. To achieve this goal, we offer customers our worldwide network of technical resources, backed by the diverse capabilities of the MCI Industries corporate family. We strive for continuous improvement and welcome your comments. For sales, technical support, and service, contact your MCI WET representative.\n\n' +
    'This O&M is issued for project: {PROJECT}.',

  s1_2:
    'This manual discloses proprietary information developed by MCI WET. This information is provided for the purpose of operating and maintaining MCI WET RO systems and may not be used for any other purpose.\n\n' +
    'MCI WET recommends that you read and understand this manual before you install, operate, or maintain this RO system. The equipment warranty may be void if you do not correctly follow these instructions.\n\n' +
    'The information provided may not cover all variations of detail concerning the proper use of equipment. For any technical questions that are not specifically answered in this manual, contact the Service Department.\n\n' +
    'The Seller reserves the right to make enhancements or changes that may not be included in the manual. It is understood that the material presented here is subject to change without notice and is for informational purposes only.\n\n' +
    'This manual is believed to be complete and accurate at the time of publication. However, the Seller assumes no responsibility for the technical content of the manufacturer literature. Due to an inability to verify all vendor-provided documentation, we can assume no responsibility for any errors and shall not be liable for damages in connection with the use of this manual.',

  s1_3_1:
    'This RO system is designed for safe and reliable operation. These systems are pressure-containing devices with pumps that have rotating parts that can be hazardous. Operators and maintenance personnel must follow proper safety procedures.\n\n' +
    'MCI shall not be liable for damage or delays caused by a failure to observe the safety alerts and instructions throughout this manual.',

  s1_3_2:
    'Ensure that you wear the following safety apparel:\n' +
    '• Insulated work gloves when handling hot bearings or using a bearing heater.\n' +
    '• Heavy work gloves when handling parts with sharp edges, especially impellers.\n' +
    '• Safety glasses (with side shields) for eye protection, especially in machine shop areas.\n' +
    '• Steel-toed shoes for foot protection when handling parts, heavy tools, and so forth.\n' +
    '• Other personal protective equipment to protect against hazardous or toxic fluids.',

  s1_3_3:
    'Ensure that you consider the following:\n' +
    '• Never operate a pump without a coupling guard properly installed.\n' +
    '• Never force piping to make a connection with a pump.\n' +
    '• Use only fasteners of the proper size and material.\n' +
    '• Ensure there are no missing fasteners.\n' +
    '• Beware of corroded or loose fasteners.',

  s1_3_4:
    'Ensure that you consider the following maintenance safety:\n' +
    '• Always lockout (LOTO) power when performing maintenance.\n' +
    '• Always isolate power from the system and relieve pressure before disassembling pumps, removing plugs or interacting with any component that might be under pressure.\n' +
    '• Use proper lifting and supporting equipment to prevent serious injury.\n' +
    '• Observe proper decontamination procedures.\n' +
    '• Know and follow company safety regulations.\n' +
    '• Never apply heat to remove impeller.\n' +
    '• Observe all cautions and warnings highlighted in the pump\'s instruction manual.',

  s1_3_5:
    'Ensure that you actively check for small leaks. Even a small leak at elevated pressures can be dangerous. When the amount of total dissolved solids (TDS) in the feed water is high, higher pressure is required to produce acceptable amounts of purified water. For example, salt water might require up to 1000 PSIG.',

  s1_3_6:
    'The reject water of this RO system is a concentrated saline solution with high electrical conductivity. We make every effort to ensure that the electrical equipment on our systems is resistant to water intrusion. Once installed, however, the system is subject to many factors beyond our control. Ensure that you consider the following:\n' +
    '• Ensure that all electrical equipment does not contact water.\n' +
    '• Immediately clean spills and repair any leaks as soon as possible.\n' +
    '• Check all electrical components on a regular basis to ensure that water-resistant seals are still in place and functional.\n' +
    '• Do not drill holes in the top surface of any electrical boxes.',

  s1_3_7:
    'Exposure to the highly concentrated reject water, especially at the high pressures of an operating RO system, can cause injury or permanent damage to the eyes, skin, and mucous membranes. Exposure to the chemicals used in cleaning, disinfection, and preservation is dangerous and might also cause permanent damage.\n\n' +
    'Ensure that you consider the following:\n' +
    '• Test all hoses and connections before using any cleaning system to clean or preserve the membranes.\n' +
    '• Do not use worn hoses or fittings.\n' +
    '• To avoid contact with chemicals, wear eye and skin protection equipment.\n' +
    '• Avoid breathing chemical fumes.',

  // —— 2 System Description ——
  s2_1:
    'The RO system is skid-mounted, preassembled, and prewired. Quality control procedures are performed on the complete system before shipment. Major components typically include structural fabrication, process piping and valves, prefiltration, RO membranes and pressure vessels, high-pressure pump, energy recovery device (where applicable), chemical injection, and the system control center.',

  s2_1_1:
    'All process equipment is affixed to and mounted on a structural skid. The skid is designed for transport, placement, and long-term support of the process equipment under the design loads of the project.',

  s2_1_2:
    'Low pressure piping operating at < 125 PSIG is made of schedule 80 PVC or specially qualified materials as shown on the project drawings. High pressure piping is stainless steel or other materials rated for the design pressure. The arrangement of piping and valves was developed for ease of service and operation.',

  s2_1_3:
    'All low pressure ball, ball check, and butterfly valves are made of schedule 80 PVC unless otherwise noted. High pressure valves are selected for the design pressure and fluid. For a complete list of valves used in this system, refer to the Mechanical Drawings in Section 11.',

  s2_1_4:
    'Prefiltration cartridge filters protect the RO membranes from particulate fouling. Replace cartridges on the interval in the maintenance schedule or when differential pressure indicates change-out.',

  s2_1_5:
    'Reverse osmosis membranes separate dissolved solids from the feed water under high pressure. Membrane type, array, and recovery are project-specific. Refer to the membrane data sheets in the attached documentation.',

  s2_1_6:
    'Fiberglass reinforced pressure vessels are utilized for the membranes. Vessel pressure rating and end-cap design must match the project design pressure. Do not exceed the nameplate rating.',

  s2_1_7:
    'The RO high pressure pump provides the feed pressure required for membrane separation. Rotating equipment can be dangerous. Remove power from the starter and lock out before any service. Refer to the pump and motor O&M in Section 7.',

  s2_1_8:
    'This system uses an energy recovery turbocharger that is constructed to transfer energy from the high-pressure reject stream to the feed stream. The turbocharger reduces the workload of the high-pressure pump, saves energy costs, and improves overall system efficiency.',

  s2_1_9:
    'The chemical injection feed system(s) consist of individual metering pumps and tanks as required for antiscalant, acid, chlorine, or other process chemicals. The control system can enable or disable each feed. For chemical injection location, refer to the P&ID in Section 11.',

  s2_1_10:
    'The system control center houses the PLC, operator interface, transmitters, safety devices, and related electrical equipment. See Section 4 for control panel components and operation.',

  s2_2:
    'This RO system also contains auxiliary components such as multimedia filtration (where provided), flush/clean-in-place (CIP) equipment, flush/clean pump, isolation valves, and CIP tank.',

  s2_2_1:
    'The multimedia filters provide initial filtration for solid contaminants upstream of the cartridge filters and membranes. Backwash operation may be manual or automatic per the project control strategy.',

  s2_2_2:
    'A permeate flush is incorporated into the system. This allows the system to flush the membranes with product water on shutdown and supports clean-in-place operations using the CIP tank and pump.',

  // —— 3 Installation ——
  s3_1:
    'When you receive the RO system, thoroughly examine the skid and components for shipping damage. Document any damage with photographs and notify the carrier and MCI WET immediately. Verify the packing list against received items.',

  s3_2:
    'If you must store the system before installation, store the system indoors in a clean, dry location protected from freezing and direct weather. Contact MCI Service if storage will exceed the period recommended for the membrane preservation method in use.',

  s3_3:
    'Ensure that only qualified personnel install the RO system. Place the skid on a level foundation capable of supporting the operating weight. Anchor per the structural drawings. Verify clearances for operation, membrane loading, and maintenance access.',

  s3_4:
    'Connect process piping per the mechanical drawings. Support piping independently so loads are not transferred into the skid nozzles. Verify gasket materials are compatible with the process fluid and cleaning chemicals.',

  s3_5:
    'Ensure that only qualified and trained electrical technicians perform electrical installation. Verify voltage, phase, frequency, and available fault current match the nameplate before energizing. Route source wiring to the RO main disconnect per the electrical schematics in Section 11.',

  s3_6_1:
    'Install multimedia or other filter media per the manufacturer instructions and project drawings before introducing process flow.',

  s3_6_2:
    'Load RO membranes into the pressure vessels per the membrane manufacturer procedure and the direction of flow marked on the vessels. Use clean technique; do not damage brine seals or O-rings. Record serial numbers in the project log.',

  // —— 4 Operation ——
  s4_1_1:
    'Conductivity sensors and transmitters monitor feed, permeate, and/or reject quality as configured. Calibrate on the interval in the maintenance schedule. For instrument layout, see the mechanical drawings in Section 11.',

  s4_1_2:
    'The HMI touch screen interface on the main control panel is the primary operator interface for status, setpoints, alarms, and manual commands. Add project-specific HMI plate screenshots and notes in this section as needed.',

  s4_1_3:
    'The System H-O-A (Hand-Off-Auto) switch selects manual, off, or automatic control of the RO train per the control narrative.',

  s4_1_4:
    'The Fault Reset push button clears latched faults after the cause is corrected and the system is safe to restart.',

  s4_1_5:
    'The Flush/Clean pump H-O-A switch selects manual, off, or automatic control of the flush/CIP pump.',

  s4_1_6:
    'The Emergency Stop push button removes power from motor starters and places the system in a safe stopped state. Investigate and clear the condition before reset and restart.',

  s4_1_7:
    'The RO control panel includes safety devices such as low-pressure switches, high-pressure switches, motor protection, and pretreatment fault inputs as configured for the project.',

  s4_1_8:
    'The system control operates automatically through the PLC when in Auto. Automatic sequences include start/stop of process equipment and standard shutdowns from safety device inputs.',

  s4_2_1:
    'Operating modes typically include Off, Manual (Hand), and Automatic. Follow the control narrative for interlocks that apply in each mode.',

  s4_2_2:
    'Manual start-up is performed from the HMI and/or H-O-A switches after verifying feed availability, valve positions, and that no active faults are present. Limit ramp rates to protect the membranes and turbocharger.',

  s4_2_3:
    'Manual shut down is performed in an orderly sequence: stop high-pressure pump as directed, complete permeate flush if required, and place switches in Off.',

  s4_2_4:
    'Automatic start-up follows the PLC sequence when the System H-O-A is in Auto and start permissives are met (tank levels, pretreatment ready, no faults).',

  s4_2_5:
    'Automatic shut down occurs on stop command, completed batch, or protective trip. If the RO system is in an alarm state, reset the alarm before restart is allowed.',

  s4_3:
    'After the operator enters setpoints for alarms and delay times in the HMI, the PLC monitors process values and device status. Active alarms display on the HMI. The RESET action on the HMI must be used after the condition is cleared.',

  s4_4:
    'Where provided, the cellular monitoring package allows remote monitoring of system status and alarms. Configure credentials and notification lists per the site IT and operations policy.',

  // —— 5 General Maintenance ——
  s5_1:
    'Often an unusual sound is the start of a maintenance problem. Listen to the equipment during rounds and correct minor leaks or issues early.',

  s5_2:
    'Verify that all buttons on the front of the control panel(s) operate correctly. Inspect indicator lamps and HMI screens. Keep the enclosure clean and dry.',

  s5_3:
    'Follow the preventative maintenance tasks in Section 5.12. Keep consumables and critical spares in stock.',

  s5_4:
    'Mineral scale, biological matter, colloidal particles, and organic foulants can reduce membrane performance. Clean when normalized performance declines per the membrane OEM guidance. Cleaning more than once per month may indicate inadequate pretreatment.',

  s5_5:
    'Over time, instruments may drift. Calibrate conductivity, pressure, flow, and level devices on the schedule in Section 5.12 and after any maintenance that disturbs the sensor.',

  s5_6:
    'Maintain an operator log of starts, stops, alarms, chemical use, and cleaning events. The log supports troubleshooting and warranty review.',

  s5_7:
    'Select cleaning chemistry based on foulant type (acid for scale, alkaline for organics, etc.). Observe temperature and pH limits from the membrane OEM.',

  s5_8:
    'An operator must monitor tank level during the cleaning process. Connect CIP hoses per the mechanical drawings in Section 11. Flush thoroughly after cleaning before returning product to service.',

  s5_9:
    'Disinfect the RO unit when required to control bacteria or mold. Follow approved chemistry and contact time. Flush completely before service.',

  s5_10_1:
    'Any membrane removed from a vessel and not immediately reinstalled must be preserved per the OEM procedure (typically sodium metabisulfite solution) and labeled.',

  s5_10_2:
    'Clean-In-Place (CIP) uses the onboard or portable cleaning system to circulate chemistry through the membrane array without removing elements.',

  s5_10_3:
    'Follow the site CIP procedure: isolate the train, connect CIP spool pieces, mix chemistry, circulate, soak as required, drain, and flush to drain before restoring service connections.',

  s5_11:
    'Use the inspection checklist to record visual and operational checks. Attach completed forms to the project maintenance file.',

  s5_12:
    'Perform daily, weekly, monthly, and annual tasks per the RO maintenance schedule table for this project. Adjust frequency if feed water quality or operating duty changes.',

  s5_13:
    'Record each membrane cleaning on the RO cleaning log sheet (date, chemistry, pH, temperature, duration, differential pressure before/after).',

  // —— 6 Troubleshooting ——
  s6:
    'Only qualified electrical and mechanical technicians should install, adjust, or service this equipment. Use this guide with instrument readings and the alarm list on the HMI.',

  s6_1:
    'Instrumentation is normally long-lasting. Verify power, calibration, sample lines, and isolation valves before replacing a transmitter. Cross-check conductivity with a calibrated handheld meter when possible.',

  s6_2:
    'O-ring leakage usually appears abruptly. Inspect vessel end-cap O-rings, interconnectors, and instrument ports. Replace damaged O-rings with the correct material and lubricate only with approved products.',

  // —— 7–11 packs ——
  s7: PACK_NOTE,
  s8: PACK_NOTE,
  s9: PACK_NOTE,
  s10: PACK_NOTE,
  s11: PACK_NOTE,
};

export function applyWetStandardVerbiage(
  fields: Record<string, string>,
  opts?: { overwrite?: boolean }
): Record<string, string> {
  const overwrite = opts?.overwrite === true;
  const next = { ...fields };
  for (const [id, text] of Object.entries(WET_STANDARD_VERBIAGE)) {
    if (!text) continue;
    if (overwrite || !String(next[id] || '').trim()) {
      next[id] = text;
    }
  }
  return next;
}

export function isWetProject(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'TRT';
}
