/**
 * Flowtronex HMI Touch Screen Interface — Section 3.5 content pack.
 * Source: FTX Standard Turf MPC O&M Manual (HMI pages).
 * Visuals: page plates via HMI_PAGE_DATA_URLS (hosted or data URLs)
 * // SHAREPOINT ADAPTER POINT — later: list items + document library assets
 */

import { HMI_PAGE_DATA_URLS } from './hmi-images-index';

export const HMI_PRESET_VERSION = '1.0.0-ftx-turf-mpc';
export const HMI_SECTION_ID = 's3_5';
export const HMI_SECTION_NUM = '3.5';
export const HMI_SECTION_TITLE = 'HMI Touch Screen Interface';
export const FLOWTRONEX_HMI_BLUE = '#1565A3';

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

export const HMI_ENTRIES: HmiScreenEntry[] = [
  { id: 'lockout', title: 'Lockout', description: 'The tile second from the left at the top of the Dashboard is the Lockouts screen. Here the operator can schedule a Lockout of a specific pump and control its ramp-down.', page: 1 },
  { id: 'auxiliary_pumps_dash', title: 'Auxiliary Pumps', description: 'This selectable tile to the right of the Lockouts pulls up the Auxiliary Pumps that make up the tertiary pump system including Lake Level monitoring, Alarms and Pump Status.', page: 1 },
  { id: 'vacuum_tanks', title: 'Vacuum Tanks', description: 'This screen is non-selectable but the settings to the gauges Min and Max PSI are editable. It is the tile directly to the right of the Auxiliary Pumps selection tile.', page: 1 },
  { id: 'fertigation_dash', title: 'Fertigation', description: 'The Fertigation access tile next to the Vacuum tanks setting tile is selectable. It allows the operator to change the system\'s manual panel switches, monitor the VFD setting and set speed points along with other parameters.', page: 1 },
  { id: 'station_filters_main', title: 'Station Filters', description: 'The Station Filter Main Screen allows operator to monitor, view and set filter flushing parameters.', page: 2 },
  { id: 'station_filters_pd', title: 'Station Filters — Pressure Differential', description: 'The Station Filter Pressure Differential allows for the trended parameters of the filter system monitored pressure parameter to be adjusted accordingly.', page: 2 },
  { id: 'station_filters_alarm', title: 'Station Filters — Alarm', description: 'The Station Filters Alarm tab allows the operator to set the monitored alarms for all station filter cycles and Brush Alarm delays.', page: 2 },
  { id: 'pump_permissives', title: 'Pump Permissives', description: 'From the Main Dashboard screen by selecting the pump icons of the system pulls up the respective pumps permissive monitor. The first image is the pump icon from dashboard and the second is the popup screen of the pump permissive when selected.', page: 2 },
  { id: 'active_alarms', title: 'Active Alarms', description: 'At the bottom left of the Dashboard is the Current System alarms display. This screen displays the system alarms that are active.', page: 3 },
  { id: 'main_discharge_flow', title: 'Main Discharge Flow', description: 'The Main Discharge Flow tile at the bottom and directly to the right of the Alarms Monitor displays the real-time system GPM delivery rate. Selecting the edit icon pulls up the Gauge Settings allowing the operator to adjust system discharge rates.', page: 3 },
  { id: 'discharge_pressure', title: 'Discharge Pressure', description: 'The Discharge Pressure Monitor tile is directly to the right of the Discharge Flow tile of the UI. Here the operator can monitor Discharge Pressures and adjust them accordingly.', page: 3 },
  { id: 'vfd_speed', title: 'VFD Speed', description: 'At the very bottom right of the Dashboard screen is the VFD Speed monitor screen. Selecting the edit tab will pull up a pop-up screen with the VFD Data and the Gauge Settings pop-up for the VFD adjustable parameters.', page: 4 },
  { id: 'mpc_configuration', title: 'MPC Configuration Settings', description: 'From the login home page, selecting the next icon "MPC Configuration" to the right of the Dashboard pulls up the Pump Station Configuration screen. Options: Home, MPC Files, Irrigation Pumps, Auxiliary Pumps, I/O Mapping, Analog Scaling, Station Filters, Lake Level Screen Controls, Fertigation, Water Quality.', page: 4 },
  { id: 'mpc_setup_backup', title: 'MPC Setup Files Backup', description: 'The MPC Setup Files allow an operator to Backup, Restore, View and Reset PLC Settings for the entire system. The Current PLC Values are available for viewing as well as Downloading them into a .CSV File.', page: 4 },
  { id: 'mpc_setup_restore', title: 'MPC Setup Files Restore', description: 'MPC Files Setup Restore PLC settings.', page: 5 },
  { id: 'irrigation_pump', title: 'Irrigation Pump', description: 'The next tab from the MPC Configuration Homepage is the Irrigation Pumps screen. It monitors all of the pumps in the system, allowing the operator to monitor alarms and view the pump information.', page: 5 },
  { id: 'auxiliary_pump_cfg', title: 'Auxiliary Pump', description: 'Second access path from the HMI that is also available from the MPC Configuration screen and the Dashboard. This selectable tile pulls up the Auxiliary Pumps that make up the tertiary pump system including Lake Level monitoring, alarms and pump status.', page: 5 },
  { id: 'auxiliary_pump_cont', title: 'Auxiliary Pump Configuration', description: 'Depending on the type of Auxiliary Pumps at facility location, different screen displays may appear.', page: 6 },
  { id: 'vacuum_pump', title: 'Vacuum Pump', description: 'Vacuum Pump screen under Auxiliary Pumps.', page: 6 },
  { id: 'io_mapping', title: 'I/O Mapping', description: 'This icon pulls up the I/O Configuration settings. Tabs: Module Enables, Analog Inputs, Analog Outputs, Flow Meter Inputs, Digital Inputs, Digital Outputs.', page: 6 },
  { id: 'analog_inputs', title: 'I/O Mapping — Analog Inputs', description: 'Analog Inputs Screen.', page: 7 },
  { id: 'analog_outputs', title: 'I/O Mapping — Analog Outputs', description: 'Analog Outputs Screen.', page: 7 },
  { id: 'flow_meter_inputs', title: 'I/O Mapping — Flow Meter Inputs', description: 'Flow Meter Inputs Screen.', page: 7 },
  { id: 'digital_inputs', title: 'I/O Mapping — Digital Inputs', description: 'Digital Inputs Screen.', page: 7 },
  { id: 'digital_outputs', title: 'I/O Mapping — Digital Outputs', description: 'Digital Outputs Screen.', page: 8 },
  { id: 'analog_scaling_inputs', title: 'Analog Scaling Inputs', description: 'Analog Scaling Screens have two selectable tabs (Inputs and Outputs). The Inputs allow you to Monitor the Inputs from system Flows, Pressures, Levels and Other.', page: 8 },
  { id: 'analog_scaling_pressure', title: 'Analog Scaling — Pressure', description: 'Pressure tab displays Discharge, Upstream and Inlet Pressures.', page: 8 },
  { id: 'analog_scaling_levels', title: 'Analog Scaling — Levels', description: 'The Levels tab displays the Input Level of the Fertigation Tanks, and the Lake Level.', page: 8 },
  { id: 'analog_scaling_other', title: 'Analog Scaling — Other', description: 'The Other tab displays the Inputs for the Vacuum Tank, VFD Speed Post, pH and Conductivity reading.', page: 9 },
  { id: 'analog_scaling_outputs', title: 'Analog Scaling Outputs', description: 'The Outputs screen displays the Main VFD Required Speed, the Jockey Pump VFD Required Speed and the Fertigation 1 and 2 Control.', page: 9 },
  { id: 'station_filters_main_cfg', title: 'Station Filters Main', description: 'This screen has adjustable Station Filter settings for the Main Filters.', page: 9 },
  { id: 'station_filters_pd_cfg', title: 'Station Filters Pressure Differential', description: 'This screen has adjustable Station Filter settings for the Pressure Differential Filters.', page: 10 },
  { id: 'station_filters_alarm_setup', title: 'Station Filters Alarm Setup', description: 'This screen allows you to Enable Alarms, Set the Alarm delays and clear the Alarm Status for the Filter Cycle 1-3 and delay the Brush 1-3 Alarms.', page: 10 },
  { id: 'station_safeties', title: 'Station Safeties', description: 'The Station Safeties page displays adjustable parameters: Pressures (Low Discharge, High Discharge, Low Inlet, Filter Differential), Low Temperature, Low Level, Phase Failure, Loss of Prime, VFD Faults, High Conductivity, User Defined.', page: 10 },
  { id: 'safeties_low_temp', title: 'Station Safeties — Low Temperature', description: 'Low Temperature safety settings.', page: 11 },
  { id: 'safeties_low_level', title: 'Station Safeties — Low Level', description: 'Low Level safety settings.', page: 11 },
  { id: 'safeties_phase_failure', title: 'Station Safeties — Phase Failure', description: 'Phase Failure safety settings.', page: 11 },
  { id: 'safeties_loss_of_prime', title: 'Station Safeties — Loss of Prime', description: 'Loss of Prime safety settings.', page: 11 },
  { id: 'safeties_vfd_faults', title: 'Station Safeties — VFD Faults', description: 'VFD Faults for Main and Jockey (TYP.).', page: 12 },
  { id: 'safeties_high_conductivity', title: 'Station Safeties — High Conductivity', description: 'High Conductivity safety settings.', page: 12 },
  { id: 'safeties_user_defined', title: 'Station Safeties — User Defined', description: 'User Defined safety settings.', page: 12 },
  { id: 'lake_level_controls', title: 'Lake Level & Controls', description: 'Lake Screen controls from the Pump Station Configuration.', page: 13 },
  { id: 'lake_level_1', title: 'Lake Level 1', description: 'Lake Level 1 TYP. of all Level Monitors.', page: 13 },
  { id: 'fertigation_cfg', title: 'Fertigation', description: 'Fertigation Control Screen is selectable second from the right of the Pump Station Configuration page.', page: 13 },
  { id: 'water_quality', title: 'Water Quality', description: 'Water Quality screen that displays the pH Probe and Conductivity.', page: 14 },
  { id: 'pump_seq_menu', title: 'Pump Sequence Parameters', description: 'From Setup on the FTX Online Demo Screen: Pump Station Setup with controls for Home, Pump Sequence Parameters, VFD Bypass, VFD Tuning, High Pressure Check, Control Service Company, Job Site Info.', page: 14 },
  { id: 'pump_seq_pm', title: 'Pump Sequence Parameters — PM Pump', description: 'Pump Sequence Parameters screen. First tab is the PM Pump.', page: 14 },
  { id: 'pump_seq_jockey', title: 'Pump Sequence Parameters — Jockey', description: 'Next Pump Sequence Screen is Jockey Sequencing.', page: 15 },
  { id: 'pump_seq_lead', title: 'Pump Sequence Parameters — Lead', description: 'Lead Pump Sequence Screen.', page: 15 },
  { id: 'pump_seq_lag', title: 'Pump Sequence Parameters — Lag 1-2', description: 'Lag 1-2 TYP. screens for the two Lag Pumps.', page: 15 },
  { id: 'pump_start_vfd_bypass', title: 'Pump Start / VFD Bypass', description: 'TYP. set-up for the PM Pump, Lead, Lag 1, and Lag 2.', page: 16 },
  { id: 'controlled_shutdown', title: 'Controlled Shutdown (VFD Tuning)', description: 'In the VFD Tuning of the Pump Station Setup section of the HMI, first tab has the adjustable VFD tuning parameters for a Controlled Shutdown.', page: 16 },
  { id: 'vfd_tuning', title: 'VFD Tuning', description: 'VFD Tuning screen.', page: 16 },
  { id: 'trends_vfd', title: 'Trends (VFD Tuning)', description: 'Trends tab under VFD Tuning.', page: 17 },
  { id: 'chart_axes', title: 'Chart Settings — Axes', description: 'Chart Settings axes configuration for VFD Tuning / Trends.', page: 17 },
  { id: 'chart_pens', title: 'Chart Settings — Pens', description: 'Chart Settings pens configuration.', page: 17 },
  { id: 'chart_plots', title: 'Chart Settings — Plots', description: 'Chart Settings plots configuration.', page: 17 },
  { id: 'chart_columns', title: 'Chart Settings — Columns', description: 'Chart Settings columns configuration.', page: 18 },
  { id: 'high_pressure_check', title: 'High Pressure Check', description: 'From the Pump Station Setup of the interface — High pressure check icon.', page: 18 },
  { id: 'control_service_contact', title: 'Control Service Contact', description: 'Two tabs when selecting the Control Service Contact. Contact information regarding system service support contact.', page: 18 },
  { id: 'job_site_info', title: 'Job Site Info', description: 'Job Site Info screen.', page: 19 },
  { id: 'station_operation', title: 'Station Operation', description: 'From the Pump Station Operation page: Home, Dashboard, Trends, Station Filters, Lockouts, Current Alarms, Alarm History, Event History, Remote Shutdown.', page: 19 },
  { id: 'trends_main', title: 'Trends', description: 'The Trends screen displays the main operational trends, and Vacuum Pressure Trends.', page: 19 },
  { id: 'trends_lake', title: 'Trends — Lake Level', description: 'Lake Level Trends screen.', page: 20 },
  { id: 'trends_vacuum', title: 'Trends — Vacuum Pressure', description: 'Vacuum Pressure Trends screen.', page: 20 },
  { id: 'lockouts_ops', title: 'Lockouts', description: 'Lockouts screen from Station Operation.', page: 20 },
  { id: 'current_alarms_ops', title: 'Current Alarms', description: 'Current Alarms screen from Station Operation.', page: 21 },
  { id: 'alarm_history', title: 'Alarm History', description: 'Chronological Alarm history of the system. Blue rows indicate alarm Cleared/Acknowledged and red rows indicate an alarm has not been cleared and remains active.', page: 21 },
  { id: 'event_history', title: 'Event History', description: 'Event History screen.', page: 21 },
  { id: 'remote_shutdown', title: 'Remote Shutdown', description: 'The Remote Shutdown button shuts down the entire system.', page: 22 },
  { id: 'station_maintenance', title: 'Station Maintenance', description: 'Accessed from the FTX Online Demo screen. Contains: Home, Pump Sequence Logic, I/O Diagnostics, Email Setup, Project Documentation, Auxiliary Pumps, Pump Runtime Records, Maintenance Alarm Setup, Irrigation Controller, Reset Flow Totals, Line Fill, Cloud Document Management, Maintenance Log, Cloud Connection Status, PC Reboot.', page: 22 },
  { id: 'pump_sequence_logic', title: 'Pump Sequence Logic', description: 'High discharge pressure counter. It counts how many times a settable pressure is exceeded. High Pressure Check will accumulate based on differential of Setpoint and Discharge Pressure.', page: 23 },
  { id: 'io_diagnostics_inputs', title: 'I/O Diagnostics — Inputs', description: 'I/O Diagnostics Inputs screen.', page: 23 },
  { id: 'io_diagnostics_outputs', title: 'I/O Diagnostics — Outputs', description: 'I/O Diagnostics Outputs screen.', page: 23 },
  { id: 'email_process_alarms', title: 'Email Setup — Process Alarms', description: 'Process Alarms Email Notification Setup.', page: 24 },
  { id: 'email_flow_reports', title: 'Email Setup — Flow Reports', description: 'Flow Reports Email Notification Setup.', page: 24 },
  { id: 'email_iot', title: 'Email Setup — IoT', description: 'IoT Email Notification Setup.', page: 24 },
  { id: 'project_doc_electrical', title: 'Project Documentation — Electrical', description: 'Electrical Schematics specific to facility.', page: 25 },
  { id: 'project_doc_mechanical', title: 'Project Documentation — Mechanical', description: 'Mechanical Schematics specific to facility.', page: 25 },
  { id: 'pump_runtime_records', title: 'Pump Runtime Records', description: 'The Pump Runtime Records screen displays all system pumps actual runtime and user\'s runtime allowing the operator to set and clear records. When clearing all data it will be lost permanently.', page: 25 },
  { id: 'maintenance_alarm_setup', title: 'Maintenance Alarm Setup', description: 'Schedule maintenance activities vs runtime totals. System Alarm Setups: Station, Pump Oiling, Valves, Electrical, Pump Performance, Full Flow Tuning, Filter Teardown, HMI Power Reboot.', page: 26 },
  { id: 'valves_alarm_setup', title: 'Valves Alarm Setup', description: 'Valves Alarm Setup screen.', page: 26 },
  { id: 'irrigation_controller', title: 'Irrigation Controller', description: 'Irrigation Controller Settings Tab.', page: 26 },
  { id: 'irrigation_controller_data', title: 'Irrigation Controller — Data', description: 'Irrigation Controller Data Tab.', page: 27 },
  { id: 'irrigation_controller_capacity', title: 'Irrigation Controller — Capacity', description: 'Irrigation Controller Capacity Tab.', page: 27 },
  { id: 'reset_flow_totals', title: 'Reset Flow Totals', description: 'Sets a new System Total Flow count, New User Total Flow and New Daily Total Flow.', page: 27 },
  { id: 'line_fill', title: 'Line Fill', description: 'The Line Fill screen assists in properly filling the system line with water and purging of air.', page: 28 },
  { id: 'cloud_document_mgmt', title: 'Cloud Document Management', description: 'Upload and store pertinent data to the cloud for operator reference.', page: 28 },
  { id: 'maintenance_log', title: 'Maintenance Log', description: 'Log entries can be reviewed with time stamp of past logs.', page: 28 },
  { id: 'maintenance_log_new', title: 'Maintenance Log — New Entry', description: 'New entries can be created and submitted, as necessary.', page: 29 },
  { id: 'cloud_connection_status', title: 'Cloud Connection Status', description: 'Display of the current system connection.', page: 29 },
  { id: 'pc_reboot', title: 'PC Reboot', description: 'PC Reboot screen.', page: 29 },
];

export const HMI_PAGE_PLATES: HmiPagePlate[] = [
  { page: 1, label: 'HMI Reference Plate 1' },
  { page: 2, label: 'HMI Reference Plate 2' },
  { page: 3, label: 'HMI Reference Plate 3' },
  { page: 4, label: 'HMI Reference Plate 4' },
  { page: 5, label: 'HMI Reference Plate 5' },
  { page: 6, label: 'HMI Reference Plate 6' },
  { page: 7, label: 'HMI Reference Plate 7' },
  { page: 8, label: 'HMI Reference Plate 8' },
  { page: 9, label: 'HMI Reference Plate 9' },
  { page: 10, label: 'HMI Reference Plate 10' },
  { page: 11, label: 'HMI Reference Plate 11' },
  { page: 12, label: 'HMI Reference Plate 12' },
  { page: 13, label: 'HMI Reference Plate 13' },
  { page: 14, label: 'HMI Reference Plate 14' },
  { page: 15, label: 'HMI Reference Plate 15' },
  { page: 16, label: 'HMI Reference Plate 16' },
  { page: 17, label: 'HMI Reference Plate 17' },
  { page: 18, label: 'HMI Reference Plate 18' },
  { page: 19, label: 'HMI Reference Plate 19' },
  { page: 20, label: 'HMI Reference Plate 20' },
  { page: 21, label: 'HMI Reference Plate 21' },
  { page: 22, label: 'HMI Reference Plate 22' },
  { page: 23, label: 'HMI Reference Plate 23' },
  { page: 24, label: 'HMI Reference Plate 24' },
  { page: 25, label: 'HMI Reference Plate 25' },
  { page: 26, label: 'HMI Reference Plate 26' },
  { page: 27, label: 'HMI Reference Plate 27' },
  { page: 28, label: 'HMI Reference Plate 28' },
  { page: 29, label: 'HMI Reference Plate 29' },
];

export function isFlowtronexFamily(projectType: string): boolean {
  const t = (projectType || '').toUpperCase();
  return t === 'PS' || t === 'FB' || t === 'CP' || t === 'FTX';
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

/**
 * Render Section 3.5 HMI pack HTML.
 * Catalog is always present. Visual plates render when plate URLs/assets are loaded.
 */
export function renderHmiPresetHtml(): string {
  const blue = FLOWTRONEX_HMI_BLUE;
  let html = '';
  html += `<p style="font-size:12px;line-height:1.55;margin:0 0 12px;">
The following screens document the Flowtronex remote operations / HMI touch-screen interface.
Screen titles, layout, and descriptions match the standard FTX Turf MPC reference.
</p>`;

  html += `<div style="margin-top:4px;">`;
  html += `<div style="background:${blue};color:#fff;font-family:'Century Gothic',CenturyGothic,sans-serif;font-size:12px;font-weight:700;padding:7px 10px;margin:0 0 10px;">HMI Screen Reference</div>`;
  HMI_ENTRIES.forEach((e) => {
    html += `<div style="margin:0 0 10px;page-break-inside:avoid;">`;
    html += `<div style="background:${blue};color:#fff;font-size:11px;font-weight:700;padding:5px 10px;">${esc(e.title)}</div>`;
    html += `<p style="font-size:11px;line-height:1.5;margin:6px 0 0;padding:0 4px;">${esc(e.description)}</p>`;
    html += `</div>`;
  });
  html += `</div>`;

  const realPlates = HMI_PAGE_PLATES.filter((plate) => {
    const src = HMI_PAGE_DATA_URLS[plate.page];
    return !!src && (src.startsWith('http') || src.startsWith('data:') || src.length > 500);
  });
  if (realPlates.length) {
    html += `<div style="margin-top:18px;">`;
    html += `<div style="background:${blue};color:#fff;font-family:'Century Gothic',CenturyGothic,sans-serif;font-size:12px;font-weight:700;padding:7px 10px;margin:0 0 10px;">HMI Screen Plates</div>`;
    realPlates.forEach((plate) => {
      const src = HMI_PAGE_DATA_URLS[plate.page];
      html += `<div class="hmi-plate" style="margin:0 0 18px;page-break-inside:avoid;">`;
      html += `<div style="background:${blue};color:#fff;font-size:11px;font-weight:700;padding:6px 10px;margin:0 0 6px;">${esc(plate.label)}</div>`;
      html += `<img src="${src}" alt="${esc(plate.label)}" crossorigin="anonymous" style="width:100%;max-width:100%;height:auto;display:block;border:1px solid #ccc;" />`;
      html += `</div>`;
    });
    html += `</div>`;
  }

  return html;
}
