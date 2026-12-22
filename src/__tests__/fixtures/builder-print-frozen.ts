// Re-baselined 2026-12-04 for DANGER at the top of the legend (DANGER, WARNING, CAUTION, NOTE) and VERT's
// new default definitions: only html / printDom / layoutDom / textPdf change, and only on cases that print
// the legend or a stock alert; with the old legend defaults the earlier values return.
// Re-baselined for the original safety legend (order WARNING, CAUTION, NOTE, DANGER; label NOTE;
// original wording) and for in-cell callouts as white three-column boxes. Only html / printDom /
// layoutDom / textPdf change, and only on cases that print a legend, a section alert, or an in-cell
// callout. After masking legend and alert markup the HTML is identical to before on every case.
// Earlier re-baselines below are historical. The printed legend is no longer the Z535.6 order or
// ANSI wording, and in-cell callouts no longer use coloured panel chips.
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
//   printType   project type the print path brands by (resolvePrintBrand)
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
    "html": "40b06eb51f8d8d12afde4672d594e7f45b4717fe2954e26dfe23f7733ab34291",
    "header": "524f4a628867dea371013ec3446fa500d79bdc742c1ae65173ef499341dd64dc",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "96251a7cd74f7a8a0fedd3a42ba00e4d08935382bb67da2b61dcf0ae5a14fe1f",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "64626dc7b9d155725811de4764717f272eee86e53da756fd3c931e7c462f14df",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "37b290bf4cb3ec057d574964ad26ce358e4624a487ae307626d943e540a6def3"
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
    "html": "72874a9b516ce08aa73c6ff72a1c905400d3cbccd59038bcb0055a3873fcdd27",
    "header": "524f4a628867dea371013ec3446fa500d79bdc742c1ae65173ef499341dd64dc",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "f92e3cf0a40376c02664e446d07760a6a4759fb8757a3a139f80934c83215366",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "ae61a281b4d4da49da693f09870f42c0111bd3092b2d0a1b2cf0852cf226f207",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "3715e22ba04fbe00a91c46c9cf9adcbd2182d29b68c747691e6c5bb81b60c01a"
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
    "html": "8fc545babe9bbaf6e8ac32fbab1a5e6f9eea549faae255a32842720c39bbdfa4",
    "header": "524f4a628867dea371013ec3446fa500d79bdc742c1ae65173ef499341dd64dc",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "81ed1560a9106a7727d8e6f000b8a9eb196e1dc1e25654f6a014d86e45cac147",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "0cb629c1d29b5d271f9f52d60e33e70dce16a9ad06bfd8f840a5ebeb8d465afd",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "07694ee3828d478a42d918e9aa9425c5678f071edb3a1c2e51473de8ea1e47b8"
  },
  "ps-blank": {
    "printType": "PS",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction"
    ],
    "html": "0149c33d3d9f855120369aec15cfaa9a58ebb6ad5727a9195ff3f2967be365bb",
    "header": "524f4a628867dea371013ec3446fa500d79bdc742c1ae65173ef499341dd64dc",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "445afe7ad5015925c4c01b690f87b0dedd499d4271b1db20bccf1f24d68d2c0c",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "53f8fdb7d0bf1759121bbf55afcd3b96d8d9b37fdb22177d1f0e1b4e532d3593",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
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
    "html": "40b06eb51f8d8d12afde4672d594e7f45b4717fe2954e26dfe23f7733ab34291",
    "header": "524f4a628867dea371013ec3446fa500d79bdc742c1ae65173ef499341dd64dc",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "96251a7cd74f7a8a0fedd3a42ba00e4d08935382bb67da2b61dcf0ae5a14fe1f",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "64626dc7b9d155725811de4764717f272eee86e53da756fd3c931e7c462f14df",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "37b290bf4cb3ec057d574964ad26ce358e4624a487ae307626d943e540a6def3"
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
    "html": "40b06eb51f8d8d12afde4672d594e7f45b4717fe2954e26dfe23f7733ab34291",
    "header": "524f4a628867dea371013ec3446fa500d79bdc742c1ae65173ef499341dd64dc",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "96251a7cd74f7a8a0fedd3a42ba00e4d08935382bb67da2b61dcf0ae5a14fe1f",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "64626dc7b9d155725811de4764717f272eee86e53da756fd3c931e7c462f14df",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "37b290bf4cb3ec057d574964ad26ce358e4624a487ae307626d943e540a6def3"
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
    "html": "2025a7b608ad6343f335401566b6740f6ede74796e805c0217be58446b01e477",
    "header": "657fd47614af4db0a1f27f0b861b42db9aa69d91186ca54edebeba411e8fc4b4",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "ba41773c2f156f14d37b38ac7a81e2de73cd6bd39692dbbf74e62406194b7988",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "4dd71150c0bfbe0ef843b42a471e5723bbe7bc47ee055fcc0f95a44be1228e66",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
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
    "html": "981a10b3f4ea7ae8814ab16c1e0461b922cb8ace76c8d8bd9fd0f9f667acf5b3",
    "header": "27b03a3f83a6dbcd435269340e426216e4e6a704959efd1afbce8efc14401dba",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "00ba3bd734d064a9e7042cc8901e11dc8ab3978ac1bae6cfa146ffb659b68bf3",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "8237ae5f683f49f5d2b38c4375dfbccd6b3ff334ae04817a02f9c8fd605f0db6",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "64e070e21d15d26b3f93b5168b4de53351b991ae01350f9c344c2de6006045a7"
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
    "html": "393bc8f0c3584c3b33f75023da8833730e4a53581762a8ae9c22f8953ff5d5bc",
    "header": "27b03a3f83a6dbcd435269340e426216e4e6a704959efd1afbce8efc14401dba",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "2b23ca9282888c9aa9642fb8e114c36afa526ce6e7a2f7dfae711bf172cf4374",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "5708e08da2c1c58f579e7dab6d97f5c64a50f7ee47fbc7291133719db9a749bf",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "4f8430291beee5d9706281b107b14d4ba51a854d01d1124b4328afecae535c0a"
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
    "html": "1c5c0cf5425e48eb42691969f40f76f64029d0397c5b8e2ac8d07e152b67c899",
    "header": "27b03a3f83a6dbcd435269340e426216e4e6a704959efd1afbce8efc14401dba",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "3a6c39791a0358cd67593daa2646f31fe576cdc50aed3b1638ffc616f75517a7",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "cb06920fa8022f944327b04249c9062f8d1366a86c1da0af10ade666d35d130e",
    "layoutCss": "41aec17b3465ee00fb2bbd0122d6f2ac92d5f54a47b3b13ca2d72962c54844bf",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "150601142099800dd756c715017e22407b45ffa8d3fcd1afadd5d27b87781df5"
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
    "html": "33e2d0000a160d4e6ef7e3b30138a9ae75657bb125ad096cabdf6cfe0266b6ce",
    "header": "27b03a3f83a6dbcd435269340e426216e4e6a704959efd1afbce8efc14401dba",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "e3720f160ae9610cd03adb4acdfde9fdd9eee2c28b9a34b201066c820f20e47e",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "6795c5f64e005fd124fe029ad4e719a0cf70ee672e190504618ee1f34753852d",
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
    "html": "a0d11b1f75814cc89ccfbeb98d1e9832caa7ab04201c063c37c813545758ffe3",
    "header": "3cd6b443306c0ddbc580182e7835f9773ffc9ed818b9c3d21f8553ef01b01ced",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "2f5b7a5bcc26917d22608fcd00b70cb3cd432fed71ef9cbb6cb4a93ab49b3b5b",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "94b28231ba66d037307e1cf98f2acdd1eeb9b3de83ff105fe048033ca2031a9e",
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
    "html": "bc7321c697c5e15c4518da3b86d8e2a3d2fde3a592d40a4e5e8ee330b4af036d",
    "header": "27b03a3f83a6dbcd435269340e426216e4e6a704959efd1afbce8efc14401dba",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "5c13a290d05c82ed2352a04e2d0ca30ae077b4ca9d085d7b1e7363a8af2858f1",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "5e33eafe206e27fbe6a5016d960e7d6560f4710cbedcae4230ab9ba00b1fbec1",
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
    "html": "d1f1b470f054e331a4f4d1847026bd539b8a4e39163161a495624e51fe7afc6e",
    "header": "5df5c96e0d43371356efbddc43bd63d714a3e47807a41fce651d8aa764e38b6a",
    "css": "bdfcc61838d9c2ca23eea87b79e3ba0a52ec6933191c91f874f480152f2f44ce",
    "printDom": "eed55512a05a0343e4fb6115b4d64db8eec23eae1d8a13477edd7c1166210621",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "6c24c60fbfd0059e6e7e002a55e2105ce544c28508cd12a3791f75659b2b00f1",
    "layoutCss": "e0f05336ee3880195e3e18719d09fadd97669ae7d3492597d1f81fadc59679a0",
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
    "html": "3fc516b7fc5973e4166c7747712fa879d55259066d1950dde5f0f1fea4875191",
    "header": "5df5c96e0d43371356efbddc43bd63d714a3e47807a41fce651d8aa764e38b6a",
    "css": "bdfcc61838d9c2ca23eea87b79e3ba0a52ec6933191c91f874f480152f2f44ce",
    "printDom": "8d3f4d718a41745ff4298529613aa2745820e777899df966a0e3d9b1fd122785",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "dc403f2135a5f876dd95765ea7e87b9d7530f650638e53bf4c49ea6d90498201",
    "layoutCss": "e0f05336ee3880195e3e18719d09fadd97669ae7d3492597d1f81fadc59679a0",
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
    "html": "bc5340d17d309524fc4f1af7c751dac444c77cd4c5cb6d0edabac47e869b280c",
    "header": "1f59c8913ebc641661e00f5be9c2799151c98430ee2b95f8dddd2b29443a82cd",
    "css": "bdfcc61838d9c2ca23eea87b79e3ba0a52ec6933191c91f874f480152f2f44ce",
    "printDom": "5ae8afdece5f3defe284272ceeed54dd89927f2e5dfddee623cb80bf6c12aa1e",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "6ae9b450a2acccc79047ad2318204fd6319ffb36bcd58c8b56b74fcb8a49f384",
    "layoutCss": "e0f05336ee3880195e3e18719d09fadd97669ae7d3492597d1f81fadc59679a0",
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
    "html": "17ad38502e9ee73fe764a4871a084c24c5b7c897e824468776f96cf2c0af0ffd",
    "header": "b91ae26d9143281fd8e9271ac6373ac0295ddc8b2a513c842868eea709184a36",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "e6d1a95b0661a30e89d4e709b919ff4d5a3aed77b715b484fe340ba2803f5f3b",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "b88db941c1f113ffd31aea94b429dfa5ad9724872af2cd2e420a344c44701ee3",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "aeb5453e3613d5a92319d641cbb330239875e4079cdb8573b71dc672e887b752"
  },
  "fb-blank": {
    "printType": "FB",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction"
    ],
    "html": "111a241be57a7089bb8b8ea82c6f616994f2a85c55c21a93a27c1e6143912a7d",
    "header": "b91ae26d9143281fd8e9271ac6373ac0295ddc8b2a513c842868eea709184a36",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "8929deb5b642bd9166669b9ca53060d7843b7b2831d691bf3fb2238456819146",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "0f79f1f80cc608e021736b87f669258f410bd271e1a7a2df47dd4763cd86258f",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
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
    "html": "e12c9aa19e34bab84cb95ce497ae2f1e64f148f59c05cd17100c24d381f664da",
    "header": "6042258f7567d1cace393b3aed7476ae5ec7569d1c795bc8921d4e70c52d8dfa",
    "css": "bdfcc61838d9c2ca23eea87b79e3ba0a52ec6933191c91f874f480152f2f44ce",
    "printDom": "40206342bd09d32d15c0f580333057c8f81fa4b6b5131d125ef312e743bd8168",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "98ccd5cc42dfed666579623ce352f5382e8b3c5453e87eede63ebf939ebca643",
    "layoutCss": "e0f05336ee3880195e3e18719d09fadd97669ae7d3492597d1f81fadc59679a0",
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
    "html": "7e0b78f3cc08c34f55018795ad925bab6a9db9070ac16f07798603383e59ae1b",
    "header": "675f2c3da85e60dbece26969ee32deb18bc59cc2f122009fba5c62e078c281d3",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "c7fc1354c9c9a588947cd08569ef0dcbad0b102651fea3aa19b1ede6ab0e953c",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "1d876df74c89ef1186c4e917d2a8d7c2cc37d04f93f784d02deb037245f98bf5",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "7bfd8caf4d4851b909a4914e04a2b8536b4bbb2470453f5943f6652ea085f298"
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
    "html": "2e4095eefb6c745263f2510613efaae8ae0b07a21b7c39394f28af199f3e825a",
    "header": "675f2c3da85e60dbece26969ee32deb18bc59cc2f122009fba5c62e078c281d3",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "cd0a837d8ece3c9dcbd587335e8d92c17f39faa32946837709734143498cf6cc",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "88c892bbef0b43faa5e827fc3b546351a3b7d30258c3e5e6a091ff82e858d130",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "836895320d3ecb6c445e37d1bec9f0f76d5203d1b905d45cf2f1e57db45fb6dd"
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
    "html": "43c88555333d9abfd7e66d32fc77495835e5975a55c5d1de7d30d8f7b1ee7154",
    "header": "aa0d4b759b3e2558f7facbedc1dc941446f363fadb293cbb731c81aabae5fdbd",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "8358f3e8874f39732c1217cb2f79e74aab97ea87dcaa61cbe874d4bd60026d2d",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "15d3a4013e111145336a8fd8e16b47b85d3ff694d959166c388650ce972e5cf0",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "dd65351cdd2ce272994a887c2c132c83320ac010bf622bd65f87af017adfa53b"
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
    "html": "43c88555333d9abfd7e66d32fc77495835e5975a55c5d1de7d30d8f7b1ee7154",
    "header": "aa0d4b759b3e2558f7facbedc1dc941446f363fadb293cbb731c81aabae5fdbd",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "8358f3e8874f39732c1217cb2f79e74aab97ea87dcaa61cbe874d4bd60026d2d",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "15d3a4013e111145336a8fd8e16b47b85d3ff694d959166c388650ce972e5cf0",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "dd65351cdd2ce272994a887c2c132c83320ac010bf622bd65f87af017adfa53b"
  },
  "wsp-cp": {
    "printType": "CP",
    "mntPrune": false,
    "majors": [
      "Section 1.0 Introduction"
    ],
    "html": "ba9bad41b21bd4ad2be81d96d940a63f0ced946d4a82b78f95d5753e27f59b00",
    "header": "380768de0dd813698337ad902e58b36df79af9f8a4a23997409f870c0f72f065",
    "css": "bdfcc61838d9c2ca23eea87b79e3ba0a52ec6933191c91f874f480152f2f44ce",
    "printDom": "d2bf64a1accef073c4930f7f3eed93d0c003e03c25f37193472fd859b826914d",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "6d245e3c5d13ebbbd544da4d0ee0a9e5e61e0225a90d9a1c43ef3a8d7b7bd1d5",
    "layoutCss": "e0f05336ee3880195e3e18719d09fadd97669ae7d3492597d1f81fadc59679a0",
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
    "html": "c7d37c473d84a7ac8dea21ccf0a516bc1493605b7d5e584d6bbb13697e76b9db",
    "header": "efc4acd37f83786d6d9211d7bb56363903583aa8741d33976868c4855e6b6fcc",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "72ecb4923893b66e3e9257e994759c222417acac45c3eddb07d475d1a97d98c7",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "9948da2e9ba69cd2293765f4f30f6dde58142a0c78ed8182f2e6118cbfde6d0a",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "461d109c78d843ca3fe8bf747053ce05eef822f43af24564566992d49eda260a"
  },
  "pcn": {
    "printType": "PS",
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
    "html": "ffba132dd9985802e0165a7e35b386dbd750d690ed53902154f6e197dade3a0d",
    "header": "0720754ad43b3178e1ae5bf2365f4b6d2f48a8b9f40b0644de5bebcb1443d7b3",
    "css": "0b8f44e669b4f88f268992945d19f1b7d448b78b45f30403a128e978ff2b76dc",
    "printDom": "bf1f8d5d0783491181823bbfb0e4208f6a215936785d047aaf232c0d64cf08e6",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "facba03de4be0d3a99becf6aa381e3e9ce33d3dfce6198d364e081f762200560",
    "layoutCss": "f9dfa5807f308ce15a0735333947da33dbc8459dfca1a365070fe3a7aec0fccc",
    "footRule": "",
    "layoutPages": 0,
    "textPdf": "847454fd6768d422ada41468328e16093c6f64ff35c70913d20319bfb0bfd7cf"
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
    "html": "8a884db1cf7f91a479b3583d233c5cb87e2b6d85913f5f4ff44e806e897ef688",
    "header": "98fd5168f9e08d20389cb7128e47784fa3dfe51f5c785af1f1e59b853c13a768",
    "css": "bdfcc61838d9c2ca23eea87b79e3ba0a52ec6933191c91f874f480152f2f44ce",
    "printDom": "fcd381adb7a9e49055d04777d51b0c216fa18c6d445f72550ec10fae322fe418",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "63314080bf69d4b9ea74c8c7c3f4b5e4dd2fe40b6483c238be60c4028f9ad20d",
    "layoutCss": "e0f05336ee3880195e3e18719d09fadd97669ae7d3492597d1f81fadc59679a0",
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
    "html": "3e38da72ebc990098357986d324959d18e229a727e06bb6335dadd6386258180",
    "header": "7fc009ded6520b3e0360d988e4117ce9639038b964edcf7cd62e0c35a48f48ae",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "17d14b8b86a9bb71994e90d5e95c0ea3ef47774452ecf9106525488cff219357",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "abdf4fd5d17fe550c520d2e44e2a3970e15a88e8a3386bf6139d6c958b867936",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "2ff0a0d63e6d3da2a110db0d750a2f86611d4a28862c35850099a614ba19ea6b"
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
    "html": "b92e3b3500e8c1b5083224abf81362280c11ad62c3291e08d41129bdafaf2cf3",
    "header": "7fc009ded6520b3e0360d988e4117ce9639038b964edcf7cd62e0c35a48f48ae",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "05d9fafcd099db99937a5dc84c2805ed924d5d2e27d6c6cd532513b82edc490f",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "833fbc72ee0c9a2c89f0c3816354de90886e20f2faf63fcf052d4f3039e10cf9",
    "layoutCss": "41aec17b3465ee00fb2bbd0122d6f2ac92d5f54a47b3b13ca2d72962c54844bf",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "7f2d6c2037ded613fa301f5def1f16399a01b706dc3a7b052f0a7f907fdfc11f"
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
    "html": "c2b3c726208bd347bd7acf07923ca6f230b2cb86a8d31acbbca2261983aa9cdf",
    "header": "fb4da99edafe7483783ec54cb7e34b94f988822ce9d8fbb6c616af805ee6fa05",
    "css": "28b257eccce0cbb227627407d6b4a13f0eebb5d5ace158b5f862d8d6a44aae21",
    "printDom": "6199d93380cd10d0b2e6b9d74f1539834572df282d01a4027321731233bcf20e",
    "printAlerts": [],
    "packErrors": [],
    "layoutDom": "da1adb2a00faddaae124dad57585607b280d7c2acfc9609513e819eadc21ea83",
    "layoutCss": "c4f8a1b5eddd5afbbae694193d53adf132529639c0fd7bd97603224f741240e3",
    "footRule": "1px solid #B1B3B3",
    "layoutPages": 0,
    "textPdf": "8d828c97f94b7540cd9d36d3e54265b27d5f0d1d64898d27237bd45282805929"
  }
};
