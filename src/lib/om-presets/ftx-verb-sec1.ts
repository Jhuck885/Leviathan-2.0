/** FTX standard verbiage — Section 1 Introduction */
import { isStaleWetProjectPhrase } from '@/lib/om-replace-wet-leak';

export const FTX_VERB_SEC1: Record<string, string> = {
  s1_1:
    'This manual provides information about the operation and maintenance of the {PROJECT} that was designed and built by Flowtronex (FTX), a division of Motor Controls Incorporated (MCI). Use this manual with the component manufacturers\' documentation for comprehensive and accurate information about the operation and maintenance of the system provided. All trademarks, service marks, and trade names used in this document are the property of their respective owners.\n\nMCI wants your complete satisfaction with our products and services. To achieve this goal, we offer customers our worldwide network of technical resources, backed by the diverse capabilities of the MCI Industries corporate family. We strive for continuous improvement and welcome your feedback.\n\nThis manual is divided into the following sections:\nSection 1. Introduction\nSection 2. Installation\nSection 3. Start-up, Operation and Alarms\nSection 4. Maintenance\nSection 5. Troubleshooting\nSection 6. Pumps and Motors\nSection 7. Mechanical Components\nSection 8. Electrical components\nSection 9. Instrumentation Components\nSection 10. Mechanical and Electrical Drawings\nSection 11. Appendix',
  s1_2:
    'This manual contains proprietary information developed by MCI for the intended purpose. It may not be used for any other application without prior written consent from MCI. MCI recommends that all personnel read and understand this manual before installing, operating, or maintaining the equipment. Failure to follow the instructions contained herein may void the equipment warranty. While every effort has been made to ensure accuracy, MCI does not guarantee that this manual covers every possible variation in equipment configuration or site condition. MCI reserves the right to make changes without prior notice.',
  s1_3_1:
    'Ensure that you wear the following safety apparel: (1) Insulated work gloves when handling hot bearings or using a bearing heater. (2) Heavy work gloves when handling parts with sharp edges, especially impellers. (3) Safety glasses (with side shields) for eye protection, especially in machine shop areas. (4) Steel-toed shoes for foot protection when handling parts, heavy tools, and so forth. (5) Other personal protective equipment to protect against hazardous or toxic fluids.',
  s1_3_2:
    'Never operate the pump station without the coupling guard properly installed. Coupling guards are required for protection from rotating parts. Do not reach under or through the guard while the station is operating. Stop the equipment and lock out / tag out power before removing any guard for service.',
  s1_3_3:
    'Only trained and authorized personnel shall operate the pump station. Follow all start-up and shutdown procedures in this manual. Do not override safety interlocks or operate the station outside of its design parameters.',
  s1_3_4:
    'Before performing maintenance, shut down the station, lock out and tag out electrical power, and relieve system pressure. Allow hot surfaces to cool. Use appropriate personal protective equipment. Never service rotating equipment while it is operating.',
  s1_3_5:
    'This system contains pressurized fluid. Relieve pressure before opening any fittings, valves, or filters. Failure to relieve pressure can result in serious injury. Follow lockout procedures and verify zero energy state before service.',
  s1_3_6:
    'Only qualified electrical technicians shall perform electrical work on this station. Disconnect and lock out incoming power before opening the control panel. Verify absence of voltage with a properly rated meter. Follow NEC and site electrical safety procedures.',
  s1_4:
    'The following table summarizes the design basis for this pump station. Update the Specifications column to match the project data sheet and drawings.',
  s1_5:
    'Inspect the pump station upon receipt for shipping damage. Compare the shipment to the packing list. Report shortages or damage to the carrier and to MCI Flowtronex immediately. Do not attempt to operate equipment that has been damaged in transit until it has been inspected and released by qualified personnel.',
  s1_6:
    'If the system must be stored before installation, store it indoors in a clean dry area protected from the weather. The station has been shipped dry; as a safety precaution, do not allow the system to freeze. Do not wrap motors in plastic sheeting, which can cause condensation and damage windings. If storage exceeds 30 days, rotate motors by hand every 30 days.',
  s1_7_1:
    'MCI Flowtronex liability is limited as stated in the applicable sales contract and warranty documents. In no event shall MCI be liable for incidental, consequential, or special damages arising from the use or inability to use this equipment.',
  s1_7_2:
    'Warranty coverage excludes misuse, abuse, or operation outside design parameters; failure to perform required maintenance; operation with fluids or process conditions outside the design basis; exposure to electrolysis, erosion, cavitation, or corrosive conditions beyond specification; and water chemistry outside acceptable ranges defined in the proposal or this manual.',
};

/** Replace {PROJECT} in Purpose with client/description context. */
export function resolvePurposeText(
  template: string,
  opts: { description?: string; client?: string }
): string {
  let desc = (opts.description || '').trim();
  if (isStaleWetProjectPhrase(desc)) desc = '';
  const project =
    desc ||
    (opts.client ? `${opts.client} pump station` : '') ||
    'pump station';
  return template.replace(/\{PROJECT\}/g, project);
}
