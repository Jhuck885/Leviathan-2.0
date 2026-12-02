// Re-baselined for the white three-column safety legend and the original icons
// (gear, yellow triangle, red triangle, blue circle i). Order and ANSI wording
// are unchanged. html / printDom / layoutDom / textPdf move on books that print
// the legend or a section alert. Cases with neither stay as they were.
// Re-baselined for the Z535.6 safety legend (locked order, NOTICE, new definitions and
// panel icons). Only html / printDom / layoutDom / textPdf changed, and only on the 13
// cases that print a safety legend; after masking legend and alert markup those three
// HTML fields match main 08de0f1 byte for byte (S4). header, css, layoutCss, majors,
// printType, packErrors, printAlerts, footRule and layoutPages are unchanged on every case.
// 17 cases with no legend are byte-identical including textPdf.
// Re-baselined for WET brand colours (lev2-wet-brand-colours): only wet-master-stock,
// wet-master-ro-preset and unnumbered-wet-outline changed. Their brand now follows brandProjectType
// (WET), so html/header/css/printDom/layoutDom/layoutCss/footRule/textPdf change for colours, rules and
// the WET print CSS only; majors, printType, pages and content are unchanged. Every other case is as before.
// What each case in builder-print-cases.ts prints after the 11 pt running-header document
// number was allowed to wrap at a hyphen (shared <wbr> + no clipping CSS). Typical freeze
// numbers stay one line, so textPdf, layoutPages, majors, alerts, packErrors, footRule and
// printType are unchanged vs 1ca5827. html/header/css/printDom/layoutDom (and layoutCss on
// 22 cases) change only for the wrap markup and CSS. Hashes are sha256 hex. Clock pinned to
// 2026-10-19T17:00Z (printed dates via fixtures/revision-date.ts), so they hold in every time zone,
// and checked identical over consecutive runs.
//   printType   project type the print path brands by (resolvePrintProjectType)
//   mntPrune    the MNT residual prune runs (isMntFilterExport), otherwise PS restore for PS
//   majors      level 1 headings in the print HTML, in order
//   html        buildOmDocumentHtml output (what Preview and Generate PDF get)
//   header      pageHeaderHtml (running header, logo by brandProjectType)
//   css         buildPrintCss for printType
//   printDom    exportOmPdf's print window document when print() is called
//   layoutDom   layoutPrintPages' hidden frame document after its print passes (Pages panel)
//   layoutCss   the CSS that layout hands the page pictures
//   textPdf     the text PDF exportOmPdf downloads when pop-ups are blocked
// jsdom has no layout, so page measures are 0 (layoutPages) and measured TOC page numbers are not
// stamped; the passes before them are covered.
export type Frozen = {
  printType: string;
  mntPrune: boolean;
  majors: string[];
  html: string;
  header: string;
  css: string;
  printDom: string;
  printAlerts: string[];
  packErrors: string[];
  layoutDom: string;
  layoutCss: string;
  footRule: string;
  layoutPages: number;
  textPdf: string;
};
export const FROZEN: Record<string, Frozen> = {
  "ps-go-by": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Installation",
      "Section 3.0 Operation and Alarms",
      "Section 4.0 Maintenance",
      "Section 5.0 Troubleshooting",
      "Section 6.0 Pumps and Motors",
      "Section 7.0 Mechanical Components",
      "Section 8.0 Electrical Components",
      "Section 9.0 Instrumentation Components",
      "Section 10.0 Mechanical and Electrical Drawings",
      "Section 11.0 APPENDIX"
    ],
    "html": "b016e3a6f964bf92962873c2b792522301e3370f315163dd30f440978f1d4750",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "369074f2988dee852ad0bd0ade30b0a9d11f6be988a94466759e4d26073bbb9d",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "f026eaa559422ff66af0e8817a26458053b01720d077db47d3b510852b84ceb4",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "70cda473695612a7c7c332177b3af41cc54c30d8286e731b4ef93e476087db45"
  },
  "ps-housing-unit": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Installation",
      "Section 3.0 Operation and Alarms",
      "Section 4.0 Maintenance",
      "Section 5.0 Troubleshooting",
      "Section 6.0 Pumps and Motors",
      "Section 7.0 Mechanical Components",
      "Section 8.0 Electrical Components",
      "Section 9.0 Instrumentation Components",
      "Section 10.0 Mechanical and Electrical Drawings",
      "Section 11.0 APPENDIX"
    ],
    "html": "01512476ecb92f1cd0a2c4434ee00f0fd2294d3e38172a8b5113671e1aaeeb36",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "dc20f013b84cda2ec23bc3d5be7fde1101dfb446dde904ef8488ef94782b9569",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "bfe696d9901c1e1a259a52be1cdc3e4c20e32773f18e06be1af23c7ed7f16258",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "9f954485f2bd2ef32851e94318575f10136529173a953285802344d53bc8323d"
  },
  "ps-wtp": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Installation",
      "Section 3.0 Operation and Alarms",
      "Section 4.0 Maintenance",
      "Section 5.0 Troubleshooting",
      "Section 6.0 Pumps and Motors",
      "Section 7.0 Mechanical Components",
      "Section 8.0 Electrical Components",
      "Section 9.0 Instrumentation Components",
      "Section 10.0 Mechanical and Electrical Drawings",
      "Section 11.0 APPENDIX"
    ],
    "html": "865dc7d157a450d86d3fd3aa8230d2dd276f908c7a0f86cc3384c9e78d81adc8",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "aa6c123cbd119d6475b44313b81b4a1bdd632816f249d3bb5d3c1166852d5b22",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "271c38a65b891fd783074b6943b2bbe73a5798b08d519496d23b36b54489977b",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "aca6e745ba1cf5ebc2ccc901643050ecb5f033477d11024240422997b5cb572a"
  },
  "ps-blank": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction"
    ],
    "html": "c4e3e4ab332d9b7aa33f655c1d4ccb1c95fc763175981441592cd6407d3e2016",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "ba48e5fefa63f2c9614f3fa5aa59e1312b7ff86d47e0982c5279cbf79002653f",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "ba8b975d0fd03c6da497f756b3b54a3ee406c3f04564c609fb9cd388f18cfeee",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "396901d6cfb7c9f111c2dbdcf6f0ddbf842fdc359cb0185f3e8c1194caf37477"
  },
  "ps-legacy-ftx-standard-turf-mpc": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Installation",
      "Section 3.0 Operation and Alarms",
      "Section 4.0 Maintenance",
      "Section 5.0 Troubleshooting",
      "Section 6.0 Pumps and Motors",
      "Section 7.0 Mechanical Components",
      "Section 8.0 Electrical Components",
      "Section 9.0 Instrumentation Components",
      "Section 10.0 Mechanical and Electrical Drawings",
      "Section 11.0 APPENDIX"
    ],
    "html": "b016e3a6f964bf92962873c2b792522301e3370f315163dd30f440978f1d4750",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "369074f2988dee852ad0bd0ade30b0a9d11f6be988a94466759e4d26073bbb9d",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "f026eaa559422ff66af0e8817a26458053b01720d077db47d3b510852b84ceb4",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "70cda473695612a7c7c332177b3af41cc54c30d8286e731b4ef93e476087db45"
  },
  "ps-legacy-custom-mpc": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Installation",
      "Section 3.0 Operation and Alarms",
      "Section 4.0 Maintenance",
      "Section 5.0 Troubleshooting",
      "Section 6.0 Pumps and Motors",
      "Section 7.0 Mechanical Components",
      "Section 8.0 Electrical Components",
      "Section 9.0 Instrumentation Components",
      "Section 10.0 Mechanical and Electrical Drawings",
      "Section 11.0 APPENDIX"
    ],
    "html": "b016e3a6f964bf92962873c2b792522301e3370f315163dd30f440978f1d4750",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "369074f2988dee852ad0bd0ade30b0a9d11f6be988a94466759e4d26073bbb9d",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "f026eaa559422ff66af0e8817a26458053b01720d077db47d3b510852b84ceb4",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "70cda473695612a7c7c332177b3af41cc54c30d8286e731b4ef93e476087db45"
  },
  "ps-mnt": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Prerequisites",
      "Section 3.0 Media Unloading",
      "Section 4.0 MEDIA LOADING",
      "Section 5.0 CLOSE, SOAK & CLASSIFY"
    ],
    "html": "d5e14100939c7adee63b9d8521e671c847865a156e727dde83851eb7e8db43b3",
    "header": "cf278a1287a268c7d328146c1e9204d004380d7c781f7a13e3c4e692cbc1bdeb",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "4fbc8b593e7955af4d0ebba7bd34913c6b238b9dc7dc2d0a3311cb3f351f5d88",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "97beece09ebc58940690fad9b727bcddfce3537785cc213f1fa69f6e0d18bf71",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "efa728e5ffbdea005487dbdbf1207a0aa45bc6324851d252bde0500f3cadd333"
  },
  "trt-plh-goby": {
    "printType": "TRT",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 System Description",
      "Section 3.0 Installation",
      "Section 4.0 Operation",
      "Section 5.0 General Maintenance",
      "Section 6.0 Troubleshooting Guide",
      "Section 7.0 Pump and Motors",
      "Section 8.0 Mechanical Components",
      "Section 9.0 Electrical Components",
      "Section 10.0 Instrumentation",
      "Section 11.0 Mechanical and Electrical Drawings",
      "Section 12.0 HMI Screenshots and Navigation"
    ],
    "html": "e900bf88d385d42f9b48cc5613f0e3b916ee48d7079956a97c130207eddeb3ee",
    "header": "1ed496c47b2dd2d3bde653b155f1a5d1f06ae1d5d7d8da605ac7fe26816dc4f7",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "8aecae0a567355adc89f1bac60415901ef41fdb01715dd54812dde894b2029cf",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "d6d8ed1351d3b7adf132d45b8d19006c5dc59dd9e5ca592a15de6694d448c863",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "61fde7b7989b92f1c62d603d7e34b77865594a418a7d70be4b16d358bf5329dc"
  },
  "trt-ro-stock": {
    "printType": "TRT",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Installation",
      "Section 3.0 Operation and Alarms",
      "Section 4.0 Maintenance",
      "Section 5.0 Troubleshooting",
      "Section 6.0 Pumps and Motors",
      "Section 7.0 Mechanical Components",
      "Section 8.0 Electrical Components",
      "Section 9.0 Instrumentation Components",
      "Section 10.0 Mechanical and Electrical Drawings",
      "Section 11.0 APPENDIX"
    ],
    "html": "5ade8af462aabac1080cb5d7a3a9608182c607b2ef026044a360a0e56319431e",
    "header": "1ed496c47b2dd2d3bde653b155f1a5d1f06ae1d5d7d8da605ac7fe26816dc4f7",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "df77a9a5515e68320573097f636f4b9c250dfc31764f087a89b3a9009cbe768e",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "fcf400bb7f465415db9989e81f4452a221d17b6b9ca6569613686a0d2cca9e92",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "08059726476c238f4af000a291f922baf5c7d08041ebbddf4a7bafdd7c8b21fd"
  },
  "trt-ro-preset": {
    "printType": "TRT",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 System Description",
      "Section 3.0 Installation",
      "Section 4.0 Operation",
      "Section 5.0 General Maintenance",
      "Section 6.0 Troubleshooting Guide",
      "Section 7.0 Pumps and Motors",
      "Section 8.0 Mechanical Components",
      "Section 9.0 Electrical Components",
      "Section 10.0 Instrumentation",
      "Section 11.0 P&ID, Mechanical and Electrical Drawings",
      "Section 12.0 HMI SCREENSHOTS & NAVIGATION",
      "Section 13.0 APPENDICES"
    ],
    "html": "50600e41e65a391a2aded678f286d8657c2a176ba9274ee6fdd554c21d042f0d",
    "header": "1ed496c47b2dd2d3bde653b155f1a5d1f06ae1d5d7d8da605ac7fe26816dc4f7",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "d1522e0c43caf30f20181881d736a3aad5859f227f712fc751a0b1b90179ec8d",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "f5279fe8a29f6b8caa231737319c7088f0aad18c3c19b8554b5f58dd50fbc181",
    "layoutCss": "41aec17b3465ee00fb2bbd0122d6f2ac92d5f54a47b3b13ca2d72962c54844bf",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "c5c66b6c611af76c3c941a44a7a6011f58d268f392274ab29a0cfc19ceb39870"
  },
  "trt-mmf-filter-maint": {
    "printType": "TRT",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Prerequisites",
      "Section 3.0 Media Unloading",
      "Section 4.0 MEDIA LOADING",
      "Section 5.0 CLOSE, SOAK & CLASSIFY"
    ],
    "html": "b1c6330c58d32d84bfa86d4e499d70973bba4905b8b24e972887cf84fb079835",
    "header": "1ed496c47b2dd2d3bde653b155f1a5d1f06ae1d5d7d8da605ac7fe26816dc4f7",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "a42d7de95d8aabd7678f4b9eb0bc2aeb04c2bf7cde93bc1187402be8ce6e24d6",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "8fd4ed12672e15d523c5b72c9c9c5699dd0cf7eb8bc56aafb2e057dc3547ad16",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "cc40370b12d66ff99461c0effa8151cb91d76539677732bc754b582b092b82a8"
  },
  "trt-mnt": {
    "printType": "TRT",
    "mntPrune": true,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Prerequisites",
      "Section 3.0 Media Unloading",
      "Section 4.0 MEDIA LOADING",
      "Section 5.0 CLOSE, SOAK & CLASSIFY"
    ],
    "html": "f0715980f243a79ae73dd00f8f3a96f7d7c74c3363687704a2585a7d347029eb",
    "header": "7d23482507c569f081cb1f1a8bfa12b6d8166865e9982250cf4826f6d881655f",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "4a9e0fd765442c4b0f9dc9e46e1ec6828c7124838d5817c0d9e7f0d2eb6fc190",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "36ba9e81d3404c79cf1502618a89b9c6932278d3b1aaa66487dffd3f2603a63c",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "9478bacd63d95c313b6fabbe82a1e97db63293332452bcc61c352fdd65de5c21"
  },
  "trt-blank": {
    "printType": "TRT",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction"
    ],
    "html": "5f678d2719a00a4630018c4a8af25ec5aac90465c97ed60e62dad108bd5b48ec",
    "header": "1ed496c47b2dd2d3bde653b155f1a5d1f06ae1d5d7d8da605ac7fe26816dc4f7",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "106908cf7b5d098818d95c30e0479500a6fd649904b1d3432109a55271387159",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "13d7fc6f579b30fda072a3a79ca74ed3e440e4a18dcbd13f822d34d0c398f277",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "1a72837585f1ffcdf096b064819cc79f0dad9c537d76611f98f5a733061ed3a1"
  },
  "cp-vms-omm": {
    "printType": "CP",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 System Description",
      "Section 3.0 Signal Chain Overview",
      "Section 4.0 COMPONENTS",
      "Section 5.0 Sensor Placement (per Pump Assembly)",
      "Section 6.0 Y-Path Utilization",
      "Section 7.0 Shop Assembly Procedures",
      "Section 8.0 Component Cut/Datasheets"
    ],
    "html": "3b13d3448b64067bcc9b6eb992097edbe1059b178552247c907c593603db2d6c",
    "header": "c6bc6c265c8d663e53765d60f23f578c0fd2e027cee2e5458224bcce00869362",
    "css": "f3a73565d321cc5e7c1fb6845913c85a8ce23542ff15c26a68be3b9f14e30d71",
    "printDom": "bffb31d79acecd4fd8d6e422177e8dff6671a7cdd6fe1369233a75852c92b915",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "e204d096fe054edac0569726ac09e5de18b90c75a00a15aed3adf7748f061edd",
    "layoutCss": "8918198c385f2b6a176b5a1ce1f6f1e35af4ef624a1077aac8d0146ae8b6a036",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "42bbf03fea62d3a0c8f581a16a2b3b79a750f8d3a9732597be25b897de1431d7"
  },
  "cp-blank": {
    "printType": "CP",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction"
    ],
    "html": "fcc9ffa10c63ed1a2fc41f91e9973653f0429426150aae323e64d2f195bb7359",
    "header": "c6bc6c265c8d663e53765d60f23f578c0fd2e027cee2e5458224bcce00869362",
    "css": "f3a73565d321cc5e7c1fb6845913c85a8ce23542ff15c26a68be3b9f14e30d71",
    "printDom": "b3ed00138adbbaf8cb25ca479ec91469860f817d23cf8052474008ecdbefdedb",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "dbfe2e158a90583a90d82ab9abe36becbcf7b77972f5feceb6c87781d6305ee9",
    "layoutCss": "8918198c385f2b6a176b5a1ce1f6f1e35af4ef624a1077aac8d0146ae8b6a036",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "d8c0918c0961b6ce6845bb058aa7cb9f478f1c99f6334483e88c06ad111f495f"
  },
  "cp-mnt": {
    "printType": "CP",
    "mntPrune": true,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 System Description",
      "Section 3.0 Signal Chain Overview",
      "Section 4.0 COMPONENTS",
      "Section 5.0 Sensor Placement (per Pump Assembly)",
      "Section 6.0 Y-Path Utilization",
      "Section 7.0 Shop Assembly Procedures",
      "Section 8.0 Component Cut/Datasheets"
    ],
    "html": "3311db451684c9878f405b106ac58b6a033465fcfa32d380031b459bf086a5b3",
    "header": "21cf53ca1602d8478887d06b931fa64d5f807d22d17024dd61cfbdca665bd329",
    "css": "f3a73565d321cc5e7c1fb6845913c85a8ce23542ff15c26a68be3b9f14e30d71",
    "printDom": "cb10390fd7e83a463ecc9cfea40fa0425e9da0b7b747c6e068574b0b40d2b99b",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "c7bb0f1e8c4f97db53a99695d3e702055ab2ed334057945cdc24d56e741f05a5",
    "layoutCss": "8918198c385f2b6a176b5a1ce1f6f1e35af4ef624a1077aac8d0146ae8b6a036",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "4946d0a0c9bb5d133d56e1b5a582ad6c2425e8652aa1d080b8e090b79e5f696c"
  },
  "fb-omm": {
    "printType": "FB",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Installation",
      "Section 3.0 Operation and Alarms",
      "Section 4.0 Maintenance",
      "Section 5.0 Troubleshooting",
      "Section 6.0 Pumps and Motors",
      "Section 7.0 Mechanical Components",
      "Section 8.0 Electrical Components",
      "Section 9.0 Instrumentation Components",
      "Section 10.0 Mechanical and Electrical Drawings",
      "Section 11.0 APPENDIX"
    ],
    "html": "49d4f1b3553e9d53ef1ccc62988e1eb4e896de1624709663b9bae0622ee88d26",
    "header": "de7383e51d701bf3e02e4fc39c2308b726d40b8733aabc7559cc43c778c580f0",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "862088df289523ee56e53f82b8d0a7701af09ae68be6531c46c5c826a82bfdd8",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "ef5f9c1538c4fc5f132054fdfaa258860329858c92d4dbe586b1974785f90e7a",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "969647cdae5e6d9328e2cb33055e51856ffab35da05c0d7cf2ac67c688baeaa5"
  },
  "fb-blank": {
    "printType": "FB",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction"
    ],
    "html": "4809cb756d7d7cca5584934521c8db6d7d8dc40378f164a58ba87e9dbdbcd6ca",
    "header": "de7383e51d701bf3e02e4fc39c2308b726d40b8733aabc7559cc43c778c580f0",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "c2642104a07648608d9f3a04377deca647e7ab161db18733cfb1bd545a4dfc98",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "5394bf12d07a56ff5f4ae3f76a312a26ca19cdc5b66cce862caf5f3222a1857f",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "53407bad4c319cf17cf10b3fe1812f496c1d9636787c73f16ac7caa28038e006"
  },
  "eng-omm": {
    "printType": "ENG",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction"
    ],
    "html": "ce0e1abd18122c609a0c5a404b18ff70f5a697de9beb93eecdd6fb8953572093",
    "header": "cc941e11beec92c74c2d55ba66ec3375d6092b07b6501b4724ab2c76a242b528",
    "css": "f3a73565d321cc5e7c1fb6845913c85a8ce23542ff15c26a68be3b9f14e30d71",
    "printDom": "deae50343dcf2b950e2d5e4af4cabc4445c650e8db4b3707ca0314a6cd366e9a",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "0e6a5c8b9d023d1faa822a820f0a5f565803c6d8a302a6176a473080f6fd69dd",
    "layoutCss": "8918198c385f2b6a176b5a1ce1f6f1e35af4ef624a1077aac8d0146ae8b6a036",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "154d2d5e6cbc18557aedc64590e3cb07399f77181dec26b0f9855b30b0258524"
  },
  "wsp-ps-endurance": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 General",
      "Section 2.0 Pumps and Motors",
      "Section 3.0 VALVES",
      "Section 4.0 SKID AND PIPING",
      "Section 5.0 Instrumentation",
      "Section 6.0 Filtration",
      "Section 7.0 Hardware",
      "Section 8.0 Control and Power",
      "Section 9.0 Auxiliary Equipment",
      "Section 10.0 Site Ready Pump Station Shelter",
      "Section 11.0 Fertigation",
      "Section 12.0 Warranty"
    ],
    "html": "dc626a4be3805fb00c8dce5325f2b5df9df3e13de3d0987b12a5bcefb9560837",
    "header": "cadd1c99af112e77ac3b811b30ec5a3ff5563649eb49c6aab67a63351cf828da",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "63228b6354bb4b39d4d8607303a2e6680690d3b04989dd76ed4e12e7fc7a72ac",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "08ad9beba555c4a1f2cfe20f65972786f9ea3b432e8821de7c34158a8f4dd0a1",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "c4951053adb0b73f8329b130c6ea7d0824a83f4e932ef181596779c710fda577"
  },
  "wsp-ps-blank": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 General",
      "Section 2.0 Pumps and Motors",
      "Section 3.0 VALVES",
      "Section 4.0 SKID AND PIPING",
      "Section 5.0 Instrumentation",
      "Section 6.0 Filtration",
      "Section 7.0 Hardware",
      "Section 8.0 Control and Power",
      "Section 9.0 Auxiliary Equipment",
      "Section 10.0 Site Ready Pump Station Shelter",
      "Section 11.0 Fertigation",
      "Section 12.0 Warranty"
    ],
    "html": "dc626a4be3805fb00c8dce5325f2b5df9df3e13de3d0987b12a5bcefb9560837",
    "header": "cadd1c99af112e77ac3b811b30ec5a3ff5563649eb49c6aab67a63351cf828da",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "63228b6354bb4b39d4d8607303a2e6680690d3b04989dd76ed4e12e7fc7a72ac",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "08ad9beba555c4a1f2cfe20f65972786f9ea3b432e8821de7c34158a8f4dd0a1",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "c4951053adb0b73f8329b130c6ea7d0824a83f4e932ef181596779c710fda577"
  },
  "wsp-trt-blank": {
    "printType": "TRT",
    "mntPrune": false,
    "majors": [
      "Section 1.0 General",
      "Section 2.0 Pumps and Motors",
      "Section 3.0 VALVES",
      "Section 4.0 SKID AND PIPING",
      "Section 5.0 Instrumentation",
      "Section 6.0 Filtration",
      "Section 7.0 Hardware",
      "Section 8.0 Control and Power",
      "Section 9.0 Auxiliary Equipment",
      "Section 10.0 Site Ready Pump Station Shelter",
      "Section 11.0 Fertigation",
      "Section 12.0 Warranty"
    ],
    "html": "e490b35b92faf4388922330f704322a53a11c2d7559b23664c5893613f7dbbbd",
    "header": "85adbe3088b99aa5362ac07a67a6fc0548a041cb047e982bc38271b40c830627",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "fbaf84cee111569d931fc01eb2e259a6b92ac100aa5486e32eb216cba89de8a1",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "4575254c90f037b14df35de23d52de8ecae455661824238609fe0df49f9156f6",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "4b5774d2170ee0d0bad58f2c444e2776167431d6223e737278a7d2664082c325"
  },
  "wsp-trt-default": {
    "printType": "TRT",
    "mntPrune": false,
    "majors": [
      "Section 1.0 General",
      "Section 2.0 Pumps and Motors",
      "Section 3.0 VALVES",
      "Section 4.0 SKID AND PIPING",
      "Section 5.0 Instrumentation",
      "Section 6.0 Filtration",
      "Section 7.0 Hardware",
      "Section 8.0 Control and Power",
      "Section 9.0 Auxiliary Equipment",
      "Section 10.0 Site Ready Pump Station Shelter",
      "Section 11.0 Fertigation",
      "Section 12.0 Warranty"
    ],
    "html": "e490b35b92faf4388922330f704322a53a11c2d7559b23664c5893613f7dbbbd",
    "header": "85adbe3088b99aa5362ac07a67a6fc0548a041cb047e982bc38271b40c830627",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "fbaf84cee111569d931fc01eb2e259a6b92ac100aa5486e32eb216cba89de8a1",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "4575254c90f037b14df35de23d52de8ecae455661824238609fe0df49f9156f6",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "4b5774d2170ee0d0bad58f2c444e2776167431d6223e737278a7d2664082c325"
  },
  "wsp-cp": {
    "printType": "CP",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction"
    ],
    "html": "e9fce8ff3a9c17a0e34ba7f39e4466ea5eb392318ab1eca7a327c93005568329",
    "header": "13c48a9a4bbec774f99d386b94ab309c76457c999ab0332217bd9996a63ae77b",
    "css": "f3a73565d321cc5e7c1fb6845913c85a8ce23542ff15c26a68be3b9f14e30d71",
    "printDom": "273d470abe021d214c301decb5a4a089afdcc09f53855293d1741e47304dd54b",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "1cf180a587290c2abf13a698f7568575f663c2c760dd195dc7241113994330d6",
    "layoutCss": "8918198c385f2b6a176b5a1ce1f6f1e35af4ef624a1077aac8d0146ae8b6a036",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "6f9060a150a52d62b9cfd7a91b0cd887cb4b43c4d9ff7f9272f4f977a65fe03c"
  },
  "wsp-fb": {
    "printType": "FB",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction"
    ],
    "html": "4abfe60747fdba811d209f82bb1d6ee55079c407ccedc6742a4e88a119b87794",
    "header": "93fec7b5d7e770f176d4de5ace85208c16ad76d3dfb47971f1d65874bbc25895",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "5b310afb8f95fae343b661cf61821c4aaa34637241ac704841e35345bd374a79",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "1524880970007759dced6449b5cb20b70563a70a796d4bc6fab02096725cf9a4",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "461d109c78d843ca3fe8bf747053ce05eef822f43af24564566992d49eda260a"
  },
  "pcn": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Installation",
      "Section 3.0 Operation and Alarms",
      "Section 4.0 Maintenance",
      "Section 5.0 Troubleshooting",
      "Section 6.0 Pumps and Motors",
      "Section 7.0 Mechanical Components",
      "Section 8.0 Electrical Components",
      "Section 9.0 Instrumentation Components",
      "Section 10.0 Mechanical and Electrical Drawings",
      "Section 11.0 APPENDIX"
    ],
    "html": "7898d37bb7faae30c02d14b02abbac196dd3b874d454ca759e7686390760be5b",
    "header": "dd652df6ed0007c3a95f3bb90dcf707dea6a24e30d51734fb1cbcb47cb8d38fe",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "fadd9883f75cda61aa1d84bd777361114d331f9f2569b1e21f6380d29609cfa5",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "0fb682fc5ee79dd7ab24b4c6a2e54b82f67475bf029de650d504fc72e0908d05",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "ab5f255f0552f10065fe7ad4f6266a3cd56a38983e661b712914779da12f0d02"
  },
  "pcn-template": {
    "printType": "ENG",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Product Change Notice",
      "Section 2.0 Revision History",
      "Section 3.0 Review and Approval",
      "Section 4.0 Change Details",
      "Section 5.0 Description of Change",
      "Section 6.0 Reason for Change",
      "Section 7.0 Implementation Plan",
      "Section 8.0 Customer Impact",
      "Section 9.0 Special Tools Required",
      "Section 10.0 Additional Training Required",
      "Section 11.0 Distribution Permissions"
    ],
    "html": "29f5315870df0c2e77e9cc91e9285f0dc1e4af3071fe2f36b5a2f328e0a81ba3",
    "header": "9ccc21c96e32294cec14686f02aa2f5feb8cc71025cc42871eff8f28b1f2fa92",
    "css": "f3a73565d321cc5e7c1fb6845913c85a8ce23542ff15c26a68be3b9f14e30d71",
    "printDom": "23e7f60b1e0b3ad832bccd101bbbae41354dc744f2211443f88b106d45f153a0",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "a96843cc56179d7c41df5c91ee908f421a76599c2295d9fec449740be5e5640f",
    "layoutCss": "8918198c385f2b6a176b5a1ce1f6f1e35af4ef624a1077aac8d0146ae8b6a036",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "f0d2e1b88a0eaa383063f084ab1080a40f92be38051800fb8afa0414dc308985"
  },
  "wet-master-stock": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 Installation",
      "Section 3.0 Operation and Alarms",
      "Section 4.0 Maintenance",
      "Section 5.0 Troubleshooting",
      "Section 6.0 Pumps and Motors",
      "Section 7.0 Mechanical Components",
      "Section 8.0 Electrical Components",
      "Section 9.0 Instrumentation Components",
      "Section 10.0 Mechanical and Electrical Drawings",
      "Section 11.0 APPENDIX"
    ],
    "html": "b7afe84f82f18d3ca8ad3ff1c443a3ca942456ccd7e1a909af4e2764f72d61b9",
    "header": "933c5b5061163348d04eb0a8229e3cd7b1927f70283cd5e5be210a809ec13ffc",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "7b7eedd01789495d968dfc2a1bcfe157b2e166492d3c39141996de16f27d0219",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "2f938689459f62bf34fb2383b4d6a7a3850783006e10b8c612b59b1161412a7b",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "05d3038c7608e276e385f05c2afc524f791ebb408b6735ac734bb14641e07672"
  },
  "wet-master-ro-preset": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 System Description",
      "Section 3.0 Installation",
      "Section 4.0 Operation",
      "Section 5.0 General Maintenance",
      "Section 6.0 Troubleshooting Guide",
      "Section 7.0 Pumps and Motors",
      "Section 8.0 Mechanical Components",
      "Section 9.0 Electrical Components",
      "Section 10.0 Instrumentation",
      "Section 11.0 P&ID, Mechanical and Electrical Drawings",
      "Section 12.0 HMI SCREENSHOTS & NAVIGATION",
      "Section 13.0 APPENDICES"
    ],
    "html": "f60df95348c31c73a37622f426a00f8b06c0b205e0d087b56a7742a78a3b7dcb",
    "header": "933c5b5061163348d04eb0a8229e3cd7b1927f70283cd5e5be210a809ec13ffc",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "7736c254c8014b87d689c2d5dc660143913253840e643d54803986195a89b050",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "ad01faa36217dbc5553e3d812441a51aece68cdd9264ae756a5a94f122f55196",
    "layoutCss": "41aec17b3465ee00fb2bbd0122d6f2ac92d5f54a47b3b13ca2d72962c54844bf",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "ff35f0dbcc3c2945fc227e4abb693bf08ae1b78b982bdaeaaa44cf9b0073f6f8"
  },
  "unnumbered-wet-outline": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction",
      "Section 2.0 System Description",
      "Section 3.0 Installation",
      "Section 4.0 Operation",
      "Section 5.0 General Maintenance",
      "Section 6.0 Troubleshooting Guide",
      "Section 7.0 Pump and Motors",
      "Section 8.0 Mechanical Components",
      "Section 9.0 Electrical Components",
      "Section 10.0 Instrumentation",
      "Section 11.0 Mechanical and Electrical Drawings",
      "Section 12.0 HMI Screenshots and Navigation"
    ],
    "html": "2967068f1f081267cd0725038e248b802cb205c3a7a7dc4b71ae27d9e4098ac9",
    "header": "51353dd4d6e673ac7a04ff2f029e01bd2bd981f4f6fec0ece8878a32fad84ec1",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "0f365702d830cebe971045e7616562ffabd4c6917ee1b4da3291ab37a44d495d",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "d5743a8eacf9879e1abc23c9a634ff8a1f86694bdfdf4ea7e08d0cd3731531c3",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "7c3c8d81972476f5cbefc707fb63391caba8634c5deeaf3c2a8aaa2a669eb087"
  }
};
