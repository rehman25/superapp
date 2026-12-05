// api/envelope.ts — assemble the request body exactly like the reference Kotlin app.
//
// Reference (Helper.getRequestHeader + every fragment's makeRequest):
//   root = { req_header_info, device_info, request_key, request_data, digest_info: "NA" }
//   check_sum = SHA512-hex( JSON(root) )   ← computed BEFORE check_sum exists
//   req_header_info.check_sum = check_sum   ← appended last
// Didit calls (get_didit_session / get_didit_verification_status) use a header-less body:
//   temp = { device_info, request_key, request_data, digest_info: "NA" }
//   digest_info = SHA512-hex( JSON(temp) )
// device_info: "NA" everywhere in the reference app except its UMPS/HCE calls, which send the real
// manufacturer/model/version + os "Android". We send the real values on every call (utils/device.ts).

import { ENV } from '../config/env';
import { DIGEST_ONLY_TYPES, NO_CHECKSUM_TYPES, RequestType, SUPERAPP_TYPES, UMPS_TYPES } from './endpoints';
import { sha512Hex } from '../security/crypto';
import { getDeviceAddr, getEnvDeviceInfo } from '../utils/device';
import { newRequestId, orgDate, orgTime } from '../utils/format';
import type { ApiRequest, ReqHeaderInfo } from './types';

export async function buildRequest<T extends Record<string, unknown>>(
  requestType: string,
  requestData: T,
): Promise<ApiRequest<T>> {
  const device_info = await getEnvDeviceInfo();
  const request_key = { request_type: requestType, request_id: 'NA' };

  if (DIGEST_ONLY_TYPES.includes(requestType)) {
    const temp = { device_info, request_key, request_data: requestData, digest_info: 'NA' };
    const digest = sha512Hex(JSON.stringify(temp));
    return { device_info, request_key, request_data: requestData, digest_info: digest };
  }

  // Samilgo Super App: the plainest body of the four — header-less, `digest_info: "NA"`, and **no
  // checksum at all**. Printed exactly like this in SEMAlgo's doc; the gateway does not enforce the
  // checksum, so nothing is added that the doc did not ask for.
  if (SUPERAPP_TYPES.includes(requestType)) {
    return { digest_info: 'NA', device_info, request_key, request_data: requestData } as unknown as ApiRequest<T>;
  }

  // UMPS / HCE: header-less, digest_info stays "NA". Each type is built exactly as the live old app (zaku
  // AllCardsHostFragment / AppoNfcFragment / TokenWorker) and Moe's "HCE SDK API for NFC" doc send it
  // (2026-10-09, chasing the `99` on "Set up Tap to Pay"):
  //   umps_token_request, umps_replenish_token_luk, umps_cardface_downloading → device_info all "NA", NO check_sum
  //   umps_token_state_update, fetch_umps_hce_card_info                       → device_info all "NA", check_sum in request_key
  //   umps_additional_processing_result                                      → the phone's real device_info, NO check_sum
  // (until then every UMPS call carried the real device_info and a check_sum).
  if (UMPS_TYPES.includes(requestType)) {
    const realDevice = requestType === RequestType.UMPS_ADDITIONAL_PROCESSING_RESULT;
    const umpsDevice = realDevice ? device_info : { name: 'NA', manufacturer: 'NA', model: 'NA', version: 'NA', os: 'NA' };
    const root = { digest_info: 'NA', device_info: umpsDevice, request_key, request_data: requestData };
    if (requestType !== RequestType.UMPS_TOKEN_STATE_UPDATE && requestType !== RequestType.FETCH_UMPS_HCE_CARD_INFO) {
      return root as unknown as ApiRequest<T>;
    }
    const check_sum = sha512Hex(JSON.stringify(root));
    return { ...root, request_key: { ...request_key, check_sum } } as unknown as ApiRequest<T>;
  }

  const now = new Date();
  const req_header_info: ReqHeaderInfo = {
    api_version: ENV.API_VERSION,
    title: ENV.API_TITLE,
    device_addr: await getDeviceAddr(),
    request_id: newRequestId(),
    org_date: orgDate(now),
    org_time: orgTime(now),
    echo_message: ENV.ECHO_MESSAGE,
  };
  // Key order matters: the checksum is SHA512 over the serialised root, and the reference app
  // (CommonOtpFragment.makeJsonRequest) inserts them in this order — req_header_info, digest_info,
  // device_info, request_key, request_data. Ours used to put digest_info last, which produced a
  // different string to hash. Verified on UAT 2026-09-27: both orders are accepted (the switch does
  // not reject either), but we now match the reference byte for byte so the checksum is never a
  // suspect again.
  // umps_cpqrc_generation exactly as Moe's "QR and Bar Code" doc and the live AppoCodeFragment build it
  // (2026-10-14): digest_info FIRST, device_info all "NA", checksum in req_header_info.
  if (requestType === RequestType.CPQRC_GENERATION) {
    const docRoot = {
      digest_info: 'NA',
      req_header_info,
      device_info: { name: 'NA', manufacturer: 'NA', model: 'NA', version: 'NA', os: 'NA' },
      request_key,
      request_data: requestData,
    };
    const sum = sha512Hex(JSON.stringify(docRoot));
    return { ...docRoot, req_header_info: { ...req_header_info, check_sum: sum } } as unknown as ApiRequest<T>;
  }
  // mapp_setpin (card Activate) — the live old app's TransactionPinSetupHelper sends device_info all "NA"
  const NA_DEVICE_TYPES: string[] = [RequestType.SET_PIN];
  const root: ApiRequest<T> = {
    req_header_info,
    digest_info: 'NA',
    device_info: NA_DEVICE_TYPES.includes(requestType) ? { name: 'NA', manufacturer: 'NA', model: 'NA', version: 'NA', os: 'NA' } : device_info,
    request_key,
    request_data: requestData,
  } as ApiRequest<T>;
  if (NO_CHECKSUM_TYPES.includes(requestType)) return root;
  const check_sum = sha512Hex(JSON.stringify(root));
  return { ...root, req_header_info: { ...req_header_info, check_sum } };
}
