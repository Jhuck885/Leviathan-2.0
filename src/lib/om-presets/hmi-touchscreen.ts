/**
 * Flowtronex HMI Touch Screen Interface — Section 3.5 content pack.
 * Applies to MCI–PS–… (Flowtronex) only.
 *
 * Layout (matches official FTX plates):
 *   1) Official intro + NOTE with red-box restricted-access screenshot inside
 *   2) each screen: blue title bar + table (screenshot left | description right)
 *
 * 3-WAY MATCH RULE (non-negotiable):
 *   Blue title text ↔ image ↔ description must match the official PDF plate.
 *   Multi-image groups under one PDF title keep the same title on each entry.
 *
 * Images: public/om-presets/hmi/hmi-page-01…97.jpg + table-note.jpg
 * Version 1.5.5 — NOTE wraps restricted-access image (keep-together).
 */

import { hmiImageSrc, HMI_TABLE_NOTE_SRC } from './hmi-images-index';
import { FTX_BRAND_BLUE } from '@/lib/brand-logos';
import { SAFETY_ICON_DATA, SAFETY_ICON_SIZE_PX } from '@/lib/om-safety-icons';

export const HMI_PRESET_VERSION = '1.5.5-note-image';
export const HMI_SECTION_ID = 's3_5';
export const HMI_SECTION_NUM = '3.5';
export const HMI_SECTION_TITLE = 'HMI Touch Screen Interface';
export const FLOWTRONEX_HMI_BLUE = FTX_BRAND_BLUE; // #00468B

export const HMI_PAGE_IMAGE_COUNT = 97;

export interface HmiScreenEntry {
  id: string;
  title: string;
  description: string;
  page: number;
}

export interface HmiPagePlate {
  page: number;
  label: string;
}

export const HMI_PAGE_PLATES: HmiPagePlate[] = Array.from(
  { length: HMI_PAGE_IMAGE_COUNT },
  (_, i) => ({ page: i + 1, label: `HMI Reference Plate ${i + 1}` })
);

/**
 * Titles + descriptions in exact visual order of screenshots in
 * FTX Standard Turf MPC O&M Manual REVB Section 3.5 / Table 3-3
 * and SECTION 3.5 HMI SCREENSHOT.pdf.
 *
 * Index 0 → hmi-page-01.jpg (Login)
 * Same title is repeated when the PDF places multiple images under one blue bar.
 */
export const HMI_ENTRIES: HmiScreenEntry[] = [
  // ── REVB p.14 (Table 3-3 start) ────────────────────────────────────────
  {
    id: 'login',
    title: 'Login',
    description:
      'To login to Remote Intelligence go to https://login.mciremoteintelligence.com/ and login with assigned credentials.',
    page: 1,
  },
  {
    id: 'facilities_login',
    title: 'Facilities Login/Landing Page',
    description: 'FTX client Login Page.',
    page: 1,
  },
  {
    id: 'dashboard_landing',
    title: 'Dashboard Landing Page',
    description:
      'Selecting “Dashboard” will display the overall system with real-time monitoring.',
    page: 1,
  },
  // Lake Level plate has two screenshots under one title bar
  {
    id: 'lake_level_1',
    title: 'Lake Level & Screen Controls',
    description:
      'The Lake Level section of the Dashboard (top left tile) is selectable for quick view of the monitored Lake Levels and Lake Screen Controls.',
    page: 1,
  },
  {
    id: 'lake_level_2',
    title: 'Lake Level & Screen Controls',
    description: 'Typical Lake Level display.',
    page: 1,
  },
  // ── REVB p.15 / SECTION p.1 ────────────────────────────────────────────
  {
    id: 'lockout',
    title: 'Lockout',
    description:
      'The tile second from the left at the top of the Dashboard is the Lockouts screen. Here the operator can schedule a Lockout of a specific pump and control its ramp-down.',
    page: 2,
  },
  {
    id: 'auxiliary_pumps_dash',
    title: 'Auxiliary Pumps',
    description:
      'This selectable tile to the right of the Lockouts pulls up the Auxiliary Pumps that make up the tertiary pump system including Lake Level monitoring, Alarms and Pump Status.',
    page: 2,
  },
  {
    id: 'vacuum_tanks',
    title: 'Vacuum Tanks',
    description:
      'This screen is non selectable but the settings to the gauges Min and Max PSI are editable. It is the tile directly to the right of the Auxiliary Pumps selection tile.',
    page: 2,
  },
  {
    id: 'fertigation_dash',
    title: 'Fertigation',
    description:
      'The Fertigation access tile next to the Vacuum Tanks setting tile is selectable. It allows the operator to change the system’s manual panel switches, monitor the VFD setting and set speed points along with other parameters.',
    page: 2,
  },
  // Station Filters plate — three screenshots under one title
  {
    id: 'station_filters_main',
    title: 'Station Filters',
    description:
      'The Station Filter Main Screen allows operator to monitor, view and set filter flushing parameters.',
    page: 3,
  },
  {
    id: 'station_filters_pd',
    title: 'Station Filters',
    description:
      'The Station Filter Pressure Differential allows for the trended parameters of the filter system monitored pressure parameter to be adjusted accordingly.',
    page: 3,
  },
  {
    id: 'station_filters_alarm',
    title: 'Station Filters',
    description:
      'The Station Filters Alarm tab allows the operator to set the monitored alarms for all station filter cycles and Brush Alarm delays.',
    page: 3,
  },
  // Pump Permissives — two images (icon + popup) under one title
  {
    id: 'pump_permissives_icon',
    title: 'Pump Permissives',
    description:
      'From the Main Dashboard screen by selecting the pump icons of the system pulls up the respective pumps permissive monitor. The first image is the pump icon from dashboard and the second is the popup screen of the pump permissive when selected.',
    page: 3,
  },
  {
    id: 'pump_permissives_popup',
    title: 'Pump Permissives',
    description:
      'From the Main Dashboard screen by selecting the pump icons of the system pulls up the respective pumps permissive monitor. The first image is the pump icon from dashboard and the second is the popup screen of the pump permissive when selected.',
    page: 3,
  },
  {
    id: 'active_alarms',
    title: 'Active Alarms',
    description:
      'At the bottom left of the Dashboard is the Current System alarms display. This screen displays the system alarms that are active.',
    page: 3,
  },
  {
    id: 'main_discharge_flow',
    title: 'Main Discharge Flow',
    description:
      'The Main Discharge Flow Tile at the bottom and directly to the right of the Alarms Monitor displays the real-time system GPM delivery rate. Selecting the edit icon pulls up the Gauge Settings allowing the operator to adjust system discharge rates.',
    page: 3,
  },
  {
    id: 'discharge_pressure',
    title: 'Discharge Pressure',
    description:
      'The Discharge Pressure Monitor tile is directly to the right of the Discharge Flow tile of the UI. Here the operator can monitor Discharge Pressures and adjust them accordingly.',
    page: 4,
  },
  {
    id: 'vfd_speed',
    title: 'VFD Speed',
    description:
      'At the very bottom right of the Dashboard screen is the VFD Speed monitor screen. Selecting the edit tab will pull up a pop-up screen with the VFD Data and the Gauge Settings pop-up for the VFD adjustable parameters.',
    page: 4,
  },
  {
    id: 'mpc_configuration',
    title: 'MPC Configuration Settings',
    description:
      'From the login home page, selecting the next icon “MPC Configuration” to the right of the Dashboard pulls up the Pump Station Configuration screen. Options: Home, MPC Files, Irrigation Pumps, Auxiliary Pumps, I/O Mapping, Analog Scaling, Station Filters, Lake Level Screen Controls, Fertigation, Water Quality.',
    page: 4,
  },
  {
    id: 'mpc_setup_backup',
    title: 'MPC Setup Files Backup',
    description:
      'The MPC Setup Files allow an operator to Backup, Restore, View and Reset PLC Settings for the entire system. The Current PLC Values are available for viewing as well as Downloading them into a .CSV File.',
    page: 4,
  },
  {
    id: 'mpc_setup_restore',
    title: 'MPC Setup Files Restore',
    description: 'MPC Files Setup Restore PLC settings.',
    page: 5,
  },
  {
    id: 'irrigation_pump',
    title: 'Irrigation Pump',
    description:
      'The next tab from the MPC Configuration Homepage is the Irrigation Pumps screen. It monitors all of the pumps in the system, allowing the operator to monitor alarms and view the pump information.',
    page: 5,
  },
  {
    id: 'auxiliary_pump',
    title: 'Auxiliary Pump',
    description:
      'Second access path from the HMI that is also available from the MPC Configuration screen and the Dashboard. This selectable tile pulls up the Auxiliary Pumps that make up the tertiary pump system including Lake Level monitoring, alarms and pump status.',
    page: 5,
  },
  {
    id: 'auxiliary_pump_cont',
    title: 'Auxiliary Pump Cont…',
    description:
      'Depending on the type of Auxiliary Pumps at facility location, different screen displays may appear.',
    page: 5,
  },
  {
    id: 'vacuum_pump',
    title: 'Vacuum Pump',
    description: 'Vacuum Pump screen under Auxiliary Pumps.',
    page: 6,
  },
  {
    id: 'io_mapping',
    title: 'I/O Mapping',
    description:
      'This icon pulls up the I/O Configuration settings. Tabs: Module Enables, Analog Inputs, Analog Outputs, Flow Meter Inputs, Digital Inputs, Digital Outputs.',
    page: 6,
  },
  {
    id: 'analog_scaling_inputs',
    title: 'Analog Scaling Inputs',
    description:
      'Analog Scaling Screens have two selectable tabs (Inputs and Outputs). The Inputs allow you to Monitor the Inputs from system Flows, Pressures, Levels and Other.',
    page: 6,
  },
  {
    id: 'analog_scaling_cont',
    title: 'Analog Scaling Cont…',
    description:
      'The Other tab displays the Inputs for the Vacuum Tank, VFD Speed Post, pH and Conductivity reading.',
    page: 6,
  },
  {
    id: 'analog_scaling_outputs',
    title: 'Analog Scaling Outputs',
    description:
      'The Outputs screen displays the Main VFD Required Speed, the Jockey Pump VFD Required Speed and the Fertigation 1 and 2 Control.',
    page: 7,
  },
  {
    id: 'station_filters_cfg_main',
    title: 'Station Filters Main',
    description: 'This screen has adjustable Station Filter settings for the Main Filters.',
    page: 7,
  },
  {
    id: 'station_filters_cfg_pd',
    title: 'Station Filters Pressure Differential',
    description:
      'This screen has adjustable Station Filter settings for the Pressure Differential Filters.',
    page: 7,
  },
  {
    id: 'station_filters_cfg_alarm',
    title: 'Station Filters Alarm Setup',
    description:
      'This screen allows you to Enable Alarms, Set the Alarm delays and clear the Alarm Status for the Filter Cycle 1-3 and delay the Brush 1-3 Alarms.',
    page: 7,
  },
  {
    id: 'station_safeties',
    title: 'Station Safeties',
    description:
      'The Station Safeties page displays adjustable parameters: Pressures (Low Discharge, High Discharge, Low Inlet, Filter Differential), Low Temperature, Low Level, Phase Failure, Loss of Prime, VFD Faults, High Conductivity, User Defined.',
    page: 8,
  },
  {
    id: 'lake_level_controls',
    title: 'Lake Level & Controls',
    description: 'Lake Screen controls from the Pump Station Configuration.',
    page: 8,
  },
  {
    id: 'fertigation_cfg',
    title: 'Fertigation',
    description:
      'Fertigation Control Screen is selectable second from the right of the Pump Station Configuration page.',
    page: 8,
  },
  {
    id: 'water_quality',
    title: 'Water Quality',
    description: 'Water Quality screen that displays the pH Probe and Conductivity.',
    page: 8,
  },
  {
    id: 'pump_seq_params',
    title: 'Pump Sequence Parameters',
    description:
      'From Setup on the FTX Online Demo Screen: Pump Station Setup with controls for Home, Pump Sequence Parameters, VFD Bypass, VFD Tuning, High Pressure Check, Control Service Company, Job Site Info.',
    page: 9,
  },
  {
    id: 'pump_seq_pm',
    title: 'Pump Sequence Parameters — PM Pump',
    description: 'Pump Sequence Parameters screen. First tab is the PM Pump.',
    page: 9,
  },
  {
    id: 'pump_seq_jockey',
    title: 'Pump Sequence Parameters — Jockey',
    description: 'Next Pump Sequence Screen is Jockey Sequencing.',
    page: 9,
  },
  {
    id: 'pump_seq_lead',
    title: 'Pump Sequence Parameters — Lead',
    description: 'Lead Pump Sequence Screen.',
    page: 9,
  },
  {
    id: 'pump_seq_lag',
    title: 'Pump Sequence Parameters — Lag 1-2',
    description: 'Lag 1-2 TYP. screens for the two Lag Pumps.',
    page: 10,
  },
  {
    id: 'pump_start_vfd_bypass',
    title: 'Pump Start / VFD Bypass',
    description: 'TYP. set-up for the PM Pump, Lead, Lag 1, and Lag 2.',
    page: 10,
  },
  {
    id: 'controlled_shutdown',
    title: 'Controlled Shutdown (VFD Tuning)',
    description:
      'In the VFD Tuning of the Pump Station Setup section of the HMI, first tab has the adjustable VFD tuning parameters for a Controlled Shutdown.',
    page: 10,
  },
  {
    id: 'vfd_tuning',
    title: 'VFD Tuning',
    description: 'VFD Tuning screen.',
    page: 10,
  },
  {
    id: 'trends_vfd',
    title: 'Trends (VFD Tuning)',
    description: 'Trends tab under VFD Tuning.',
    page: 11,
  },
  {
    id: 'chart_settings',
    title: 'Chart Settings',
    description: 'Chart Settings for VFD Tuning / Trends.',
    page: 11,
  },
  {
    id: 'high_pressure_check',
    title: 'High Pressure Check',
    description: 'From the Pump Station Setup of the interface — High pressure check icon.',
    page: 11,
  },
  {
    id: 'control_service_contact',
    title: 'Control Service Contact',
    description:
      'Two tabs when selecting the Control Service Contact. Contact information regarding system service support contact.',
    page: 11,
  },
  {
    id: 'job_site_info',
    title: 'Job Site Info',
    description: 'Job Site Info screen.',
    page: 12,
  },
  {
    id: 'station_operation',
    title: 'Station Operation',
    description:
      'From the Pump Station Operation page: Home, Dashboard, Trends, Station Filters, Lockouts, Current Alarms, Alarm History, Event History, Remote Shutdown.',
    page: 12,
  },
  {
    id: 'trends',
    title: 'Trends',
    description:
      'The Trends screen displays the main operational trends, and Vacuum Pressure Trends.',
    page: 12,
  },
  {
    id: 'trends_cont',
    title: 'Trends Cont…',
    description: 'Lake Level Trends screen. Vacuum Pressure Trends screen.',
    page: 12,
  },
  {
    id: 'lockouts_ops',
    title: 'Lockouts',
    description: 'Lockouts screen from Station Operation.',
    page: 13,
  },
  {
    id: 'current_alarms_ops',
    title: 'Current Alarms',
    description: 'Current Alarms screen from Station Operation.',
    page: 13,
  },
  {
    id: 'alarm_history',
    title: 'Alarm History',
    description:
      'Chronological Alarm history of the system. The blue rows indicate alarm Cleared/Acknowledged and the red rows indicate an alarm has not been cleared and remains active.',
    page: 13,
  },
  {
    id: 'event_history',
    title: 'Event History',
    description: 'Event History screen.',
    page: 13,
  },
  {
    id: 'remote_shutdown',
    title: 'Remote Shutdown',
    description: 'The Remote Shutdown button shuts down the entire system.',
    page: 14,
  },
  {
    id: 'station_maintenance',
    title: 'Station Maintenance',
    description:
      'Accessed from the FTX Online Demo screen. Contains: Home, Pump Sequence Logic, I/O Diagnostics, Email Setup, Project Documentation, Auxiliary Pumps, Pump Runtime Records, Maintenance Alarm Setup, Irrigation Controller, Reset Flow Totals, Line Fill, Cloud Document Management, Maintenance Log, Cloud Connection Status, PC Reboot.',
    page: 14,
  },
  {
    id: 'pump_sequence_logic',
    title: 'Pump Sequence Logic',
    description:
      'High discharge pressure counter. It counts how many times a settable pressure is exceeded. High Pressure Check will accumulate based on differential of Setpoint and Discharge Pressure.',
    page: 14,
  },
  {
    id: 'io_diagnostics',
    title: 'I/O Diagnostics',
    description: 'I/O Diagnostics Inputs and Outputs screens.',
    page: 14,
  },
  {
    id: 'email_setup',
    title: 'Email Setup',
    description: 'Process Alarms, Flow Reports, and IoT Email Notification Setup.',
    page: 15,
  },
  {
    id: 'project_documentation',
    title: 'Project Documentation',
    description: 'Electrical and Mechanical Schematics specific to facility.',
    page: 15,
  },
  {
    id: 'pump_runtime_records',
    title: 'Pump Runtime Records',
    description:
      'The Pump Runtime Records screen displays all system pumps actual runtime and user’s runtime allowing the operator to set and clear records. When clearing all data it will be lost permanently.',
    page: 15,
  },
  {
    id: 'maintenance_alarm_setup',
    title: 'Maintenance Alarm Setup',
    description:
      'This screen allows the operators to schedule maintenance activities vs runtime totals.',
    page: 15,
  },
  {
    id: 'irrigation_controller',
    title: 'Irrigation Controller',
    description: 'Irrigation Controller Settings, Data, and Capacity Tabs.',
    page: 16,
  },
  {
    id: 'reset_flow_totals',
    title: 'Reset Flow Totals',
    description:
      'Sets a new System Total Flow count, New User Total Flow and New Daily Total Flow.',
    page: 16,
  },
  {
    id: 'line_fill',
    title: 'Line Fill',
    description:
      'The Line Fill screen assists in properly filling the system line with water and purging of air.',
    page: 16,
  },
  {
    id: 'cloud_document_mgmt',
    title: 'Cloud Document Management',
    description: 'Upload and store pertinent data to the cloud for operator reference.',
    page: 16,
  },
  {
    id: 'maintenance_log',
    title: 'Maintenance Log',
    description:
      'Log entries can be reviewed with time stamp of past logs. New entries can be created and submitted, as necessary.',
    page: 17,
  },
  {
    id: 'cloud_connection_status',
    title: 'Cloud Connection Status',
    description: 'Display of the current system connection.',
    page: 17,
  },
  {
    id: 'pc_reboot',
    title: 'PC Reboot',
    description: 'PC Reboot screen.',
    page: 17,
  },
];

export function isFlowtronexFamily(projectType: string): boolean {
  return (projectType || '').toUpperCase() === 'PS';
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** One screen block: blue title + image left / description right */
function renderHmiScreenBlock(title: string, description: string, imageSrc: string): string {
  const blue = FLOWTRONEX_HMI_BLUE;
  let html = `<div class="hmi-plate" style="margin:0 0 14px;page-break-inside:avoid;break-inside:avoid;font-family:'Century Gothic',CenturyGothic,sans-serif;">`;

  // Title bar (full width) — exact text from official plate
  html += `<div style="background:${blue};color:#fff;font-size:12px;font-weight:700;text-align:center;padding:7px 10px;">${esc(title)}</div>`;

  // Body: screenshot left | description right
  html += `<table style="width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid ${blue};border-top:none;">`;
  html += `<colgroup><col style="width:72%;" /><col style="width:28%;" /></colgroup>`;
  html += `<tbody><tr>`;
  html += `<td style="vertical-align:top;padding:0;border-right:1px solid #ddd;background:#111;">`;
  html += `<img src="${imageSrc}" alt="${esc(title)}" crossorigin="anonymous" style="width:100%;max-width:100%;height:auto;display:block;" onerror="this.style.display='none'" />`;
  html += `</td>`;
  html += `<td style="vertical-align:top;padding:12px 10px;background:#fff;font-size:11px;line-height:1.5;color:#111;">${esc(description)}</td>`;
  html += `</tr></tbody></table>`;
  html += `</div>`;
  return html;
}

/**
 * NOTE callout with the restricted-access screenshot inside the message cell.
 * Matches official layout: icon | NOTE | image (red-box example).
 * Entire block is page-break-inside:avoid so it never splits.
 */
function renderNoteWithImage(imageSrc: string): string {
  const iconSrc = SAFETY_ICON_DATA.NOTE;
  const s = SAFETY_ICON_SIZE_PX;
  let html =
    `<div class="om-safety-alert hmi-note-with-image" style="margin:12px 0 14px;font-family:'Century Gothic',CenturyGothic,sans-serif;page-break-inside:avoid;break-inside:avoid;">`;
  html += `<table style="width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #222;font-size:11px;page-break-inside:avoid;break-inside:avoid;">`;
  html += `<colgroup><col style="width:48px;" /><col style="width:88px;" /><col /></colgroup>`;
  html += `<tbody><tr>`;
  html += `<td style="border:1px solid #222;text-align:center;vertical-align:middle;padding:6px 4px;background:#fff;">`;
  html += `<img src="${iconSrc}" alt="NOTE" width="${s}" height="${s}" style="width:${s}px;height:${s}px;max-width:${s}px;max-height:${s}px;display:inline-block;vertical-align:middle;" />`;
  html += `</td>`;
  html += `<td style="border:1px solid #222;text-align:left;vertical-align:middle;padding:8px 10px;font-weight:700;letter-spacing:0.03em;background:#fff;">NOTE</td>`;
  html += `<td style="border:1px solid #222;text-align:center;vertical-align:middle;padding:8px;background:#fff;">`;
  html += `<img src="${imageSrc}" alt="Restricted access example" crossorigin="anonymous" style="max-width:100%;height:auto;display:block;margin:0 auto;" onerror="this.style.display='none'" />`;
  html += `</td>`;
  html += `</tr></tbody></table></div>`;
  return html;
}

/**
 * Section 3.5 HTML — 3-way match (title ↔ image ↔ description) to official FTX plates.
 * Intro → restricted-access para → NOTE(with image) → tile-selections line → Login plates.
 */
export function renderHmiPresetHtml(): string {
  let html = '';

  html += `<p style="font-size:12px;line-height:1.55;margin:0 0 10px;color:#111;font-family:'Century Gothic',CenturyGothic,sans-serif;">
The Color Touch Screen Interface is menu driven and utilizes menu selection push buttons to move you to the appropriate section for data entry, system monitoring, or reviewing and acknowledging alarms. It is not necessary to log in to the system to monitor the pump station parameters. Press STATION OPERATION on the MAIN SCREEN and you can monitor the station parameters, but you cannot change any of the settings.
</p>`;

  html += `<p style="font-size:12px;line-height:1.55;margin:0 0 12px;color:#111;font-family:'Century Gothic',CenturyGothic,sans-serif;">
Regarding your system’s login credentials some access could be restricted, which will show as grayed out. Contact your MCI Remote Intelligence representative for any assistance. Notice the below screenshot example of what an operator will see in the event Admin access is not available in the red highlight box.
</p>`;

  // NOTE table with restricted-access image inside the third cell (matches 4th screenshot)
  html += renderNoteWithImage(HMI_TABLE_NOTE_SRC);

  // Tile-selections lead-in after the NOTE+image block
  html += `<p style="font-size:12px;line-height:1.55;margin:0 0 14px;color:#111;font-family:'Century Gothic',CenturyGothic,sans-serif;">
The following images displayed are tile selections from left to right in the User Interface (UI).
</p>`;

  // Primary entries — sequential image index locked to PDF visual order
  HMI_ENTRIES.forEach((e, idx) => {
    html += renderHmiScreenBlock(e.title, e.description, hmiImageSrc(idx + 1));
  });

  // Any remaining plates beyond the coded entry list still render
  const used = HMI_ENTRIES.length;
  if (HMI_PAGE_IMAGE_COUNT > used) {
    for (let i = used + 1; i <= HMI_PAGE_IMAGE_COUNT; i++) {
      html += renderHmiScreenBlock(
        `HMI Reference Plate ${i}`,
        'Additional HMI reference screen.',
        hmiImageSrc(i)
      );
    }
  }

  return html;
}
