// Re-baselined for the original safety legend (order WARNING, CAUTION, NOTE, DANGER; label NOTE;
// original wording). Only html / printDom / layoutDom / textPdf changed, on the same 13 cases that
// print a legend or a section alert. After masking legend and alert markup the HTML is identical to
// before on every case.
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
    "html": "914f868473eca0de0833be1cb39f66ad8c6b8323a0576d5f15077d227899c46b",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "1f079659303b6d48f395a402889fbae7a2acef28dfca4fc258a40a5b116f7906",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "a9499ce99c54742e140dcf6f291735a8d06092cc8d4a040895ae2774c55af660",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "8d07e29bc89663a73bdc5f80755f3668bcb9009734d4b6a4e43f41fcd5a496c3"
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
    "html": "c8b6136add473a65d72e3e225fc0684e2bc9e4239b7aa3e3b1f13403e5e0f583",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "9bb2fff705850128ff83900bed595f0e624897fd981663b64ccbc2b2c157767c",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "2d4a9a211f5cbefeb77ab415d845a9d1def8f883348775264585694593863905",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "8dbd2ec06d79545d5e735a653727b31556b9cb8f57d17fc22816158ab405d6c2"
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
    "html": "2e1fb3dc29df804b34511498589fe693df8847bea24f5ce8938f71f191b9ac8c",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "dee586de3be9c1f7027672363929b37e516bbef8b86df4e9dcfd5eb67f886ea9",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "edd5cac1a69733e0bd0453b0c2687dcfeedf726636dc8202b9240cdd876d42f4",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "c2538669c24d10a3a9307eadd31993914088f74a05de8acf4347374ed9525695"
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
    "html": "914f868473eca0de0833be1cb39f66ad8c6b8323a0576d5f15077d227899c46b",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "1f079659303b6d48f395a402889fbae7a2acef28dfca4fc258a40a5b116f7906",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "a9499ce99c54742e140dcf6f291735a8d06092cc8d4a040895ae2774c55af660",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "8d07e29bc89663a73bdc5f80755f3668bcb9009734d4b6a4e43f41fcd5a496c3"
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
    "html": "914f868473eca0de0833be1cb39f66ad8c6b8323a0576d5f15077d227899c46b",
    "header": "27203aeeee6d0eb475af372b5160850ba1044373c84ac26ffb9c95d5b5e30062",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "1f079659303b6d48f395a402889fbae7a2acef28dfca4fc258a40a5b116f7906",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "a9499ce99c54742e140dcf6f291735a8d06092cc8d4a040895ae2774c55af660",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "8d07e29bc89663a73bdc5f80755f3668bcb9009734d4b6a4e43f41fcd5a496c3"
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
    "html": "e4732435db402b3fdcc3c72ef74bac6eb4f491551afda8cf96dcf5eb2ce1fabd",
    "header": "1ed496c47b2dd2d3bde653b155f1a5d1f06ae1d5d7d8da605ac7fe26816dc4f7",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "998e7ca83cf7410e5de7d870368b6616c5a26a5bf0b331a778d02bfc18a31e07",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "13b28bdce5784d87f599e9843794655e8af7726cc7a1b585847bd421bb1c3aff",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "4a1508ba62583e50639fdde9fbebad5363f4f7f315f73a6e3bc8be757714b86c"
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
    "html": "7be2a3eba37add8b83ac22af7ab0d15cb45ea81941b05061995885a2a68516cb",
    "header": "1ed496c47b2dd2d3bde653b155f1a5d1f06ae1d5d7d8da605ac7fe26816dc4f7",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "c195f10a14fb69144dad15e2b5bcecab860c372baefb6d3652656534478ca96d",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "c5b8c7053793afba2e76f453af3461487469094d9f77dce6175aa7a0c888ee3e",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "cee36d3219e66257ff4464a84bb299ab8064469008049c6f24581e75f6bfb142"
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
    "html": "8fb7f8627e6fc1cbd76681c6eb6b11bdeae7318946864d26ec7e29ea8781c72d",
    "header": "1ed496c47b2dd2d3bde653b155f1a5d1f06ae1d5d7d8da605ac7fe26816dc4f7",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "9397e040fe7a980d4854576c6741439c76db490ee37aba00c2c37f68b5b67e8e",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "7fa9c20ce09daa97b3c2eec50bd6cb68a6229b1770f36a9afd099152198886a0",
    "layoutCss": "41aec17b3465ee00fb2bbd0122d6f2ac92d5f54a47b3b13ca2d72962c54844bf",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "5ed164ff380adddd901e09e9d902ac2b57ec5c98d5625c2248fb964295d3fe48"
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
    "html": "4a115cde846706ac30c1f5c62838847141aca617a5c0a7514f05bf38091c95d4",
    "header": "de7383e51d701bf3e02e4fc39c2308b726d40b8733aabc7559cc43c778c580f0",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "a885b577238c242a351bd89f5021699491fe6e7fa006f7bdc0d146b69f30931d",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "143636f565fa0dfc4d9caf54738827d6b8157bc9cf699dbf6008a3b9e3557714",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "cebc3d321469757d89023f8e90ae28e85276c15de44673837906d79dc9c84a90"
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
    "html": "8472bbdd9233f5748db38f3ad7e2fa4bbf3b0d65434b579472360c048133acc7",
    "header": "dd652df6ed0007c3a95f3bb90dcf707dea6a24e30d51734fb1cbcb47cb8d38fe",
    "css": "d289432e4791c4ad79e7b9fedfde979971049729aa735fbaabdf9060bb834fda",
    "printDom": "b7febbebd6ddac508cd78549bf69a06c5c0a2def36c497af21a1b5660b5c9338",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "1536233dcfc4b7cea4a98fc3e3e5be43800a47446f486b3ea0fafef550d2d54b",
    "layoutCss": "cb4f4b14d71db60cdefc1b0bc44967adbd055e420636e5104276ac329bbc9557",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "9add48b6fffe4e08ad0df105b8cb9e8b174927372492147bf09584a0c133b0db"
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
    "html": "019f2c23217ee7810895cdbc37c3b1871762763a37be088cf140444ba8b79a9b",
    "header": "933c5b5061163348d04eb0a8229e3cd7b1927f70283cd5e5be210a809ec13ffc",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "7f41af68f6f8b263a173deb582e16ae768411ce3ab21f54d7c30d94c0ecce30e",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "fda2666cfac6a4bc0f54c164864223bbc64e03a4f0ca135003010cf9daf6dda4",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "690364b88a927370c655f37df80eefc3680bbf9e7e3cf242b4c21e0cb4473b62"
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
    "html": "b8a49ae359207eea5397159484549ca055c15cd70a7765e07932e0115f80ebc0",
    "header": "933c5b5061163348d04eb0a8229e3cd7b1927f70283cd5e5be210a809ec13ffc",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "458d4085c35bf7a85a8d45cdedde7ac30cec21a25125f6722a7d4c2a9883eafe",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "5a12182988bcc44c31db73f3a56789bbe68119d92ce48dd77b20b89a7a40b863",
    "layoutCss": "41aec17b3465ee00fb2bbd0122d6f2ac92d5f54a47b3b13ca2d72962c54844bf",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "2fab1a16fb69521262541e80a05a9afd7a02565b335d38330cf6c65c5fcae7a0"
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
    "html": "d2942b9ef96c609af1391102b5599d4a0628e4641e7fb09ef17048d3aa0b3663",
    "header": "51353dd4d6e673ac7a04ff2f029e01bd2bd981f4f6fec0ece8878a32fad84ec1",
    "css": "0cc3c27bb2be80fe216df237acd6fd9c25b2f4c5b5dee8192c3e8b8d5cd596c2",
    "printDom": "0aa1d9637dd13ae9f35b1dd0eb8eceea69e2cc605dd30a6509c78a2e55db170e",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "0476bfc36bd4b663fe7d9e8869c8597af363ac026be759387aa9827dfeec91f3",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "eb81785cdc4fc2fe81c7c1354e5ecb907798f1b4da006c01356935ad8d5fd93a"
  }
};
