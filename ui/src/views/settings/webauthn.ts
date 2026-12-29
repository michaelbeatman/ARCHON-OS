/* WebAuthn / Passkey helpers — TypeScript port of `static/js/passkey_hitl.js`.
 *
 * The browser flow lives in `static/js/passkey_hitl.js`, **not** in
 * `static/js/auth_manager.js`; the Base64URL helpers and the register/assert
 * sequence below are verbatim ports of that file, tightened for strict TS.
 *
 * Only pure functions and thin fetch wrappers — no React state here.
 */

import { apiFetch } from "@/lib/api";
import {
  PASSKEY_HITL_OPTIONS_API,
  PASSKEY_HITL_VERIFY_API,
  PASSKEY_REGISTER_OPTIONS_API,
  PASSKEY_REGISTER_VERIFY_API,
  type PasskeyConfig,
  type RegistrationOptionsJson,
  type RegistrationOptionsResponse,
  type RegistrationVerifyPayload,
} from "./shared";

/* -------------------------------------------------------------------------- *
 * Base64URL <-> ArrayBuffer
 * -------------------------------------------------------------------------- */

/** Decodes a Base64URL string into an ArrayBuffer (WebAuthn JSON → binary). */
export function b64uToBuf(b64u: string): ArrayBuffer {
  const pad = "=".repeat((4 - (b64u.length % 4)) % 4);
  const b64 = (b64u + pad).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** Encodes an ArrayBuffer as unpadded Base64URL (binary → WebAuthn JSON). */
export function bufToB64u(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i] ?? 0);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/* -------------------------------------------------------------------------- *
 * Capability probe
 * -------------------------------------------------------------------------- */

/** Same message the legacy UI shows; a plain `http://<lan-ip>` context fails this. */
export const WEBAUTHN_UNSUPPORTED_MESSAGE =
  "WebAuthn / Passkeys werden von diesem Browser oder Kontext (nur localhost/HTTPS) nicht unterstützt.";

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.credentials !== "undefined"
  );
}

/* -------------------------------------------------------------------------- *
 * Registration
 * -------------------------------------------------------------------------- */

/** Options as delivered by the server (Base64URL strings). */
export type ServerRegistrationOptions = RegistrationOptionsJson;

/**
 * Converts the JSON options into a `PublicKeyCredentialCreationOptions` object:
 * `challenge`, `user.id` and every `excludeCredentials[].id` become binary.
 */
export function toCreationOptions(opts: ServerRegistrationOptions): PublicKeyCredentialCreationOptions {
  const exclude = (opts.excludeCredentials ?? []).map((cred) => ({
    id: b64uToBuf(cred.id),
    type: (cred.type ?? "public-key") as PublicKeyCredentialType,
    ...(cred.transports ? { transports: cred.transports as AuthenticatorTransport[] } : {}),
  }));

  return {
    challenge: b64uToBuf(opts.challenge),
    rp: { name: opts.rp.name, id: opts.rp.id },
    user: {
      id: b64uToBuf(opts.user.id),
      name: opts.user.name,
      displayName: opts.user.displayName,
    },
    pubKeyCredParams: opts.pubKeyCredParams.map((param) => ({
      type: param.type as PublicKeyCredentialType,
      alg: param.alg,
    })),
    timeout: opts.timeout,
    attestation: (opts.attestation ?? "direct") as AttestationConveyancePreference,
    excludeCredentials: exclude,
    ...(opts.authenticatorSelection
      ? { authenticatorSelection: opts.authenticatorSelection as AuthenticatorSelectionCriteria }
      : {}),
  };
}

/**
 * Runs the whole registration ceremony.
 *
 * The SPKI route is mandatory: `getPublicKey()` only exists on modern
 * Chromium/Firefox/Edge. Where it is missing we fail with an explicit message
 * instead of silently posting an empty key.
 */
export async function registerPasskey(
  userId: string,
  username: string,
  label: string,
  proofToken?: string,
): Promise<PasskeyConfig> {
  if (!isWebAuthnSupported()) {
    throw new Error(WEBAUTHN_UNSUPPORTED_MESSAGE);
  }

  const optionsRes = await apiFetch<RegistrationOptionsResponse>(PASSKEY_REGISTER_OPTIONS_API, {
    method: "POST",
    body: { user_id: userId, username },
  });
  if (!optionsRes.options) {
    throw new Error("Der Server hat keine Registrierungs-Optionen geliefert.");
  }

  const credential = (await navigator.credentials.create({
    publicKey: toCreationOptions(optionsRes.options),
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error("Passkey-Registrierung wurde abgebrochen.");
  }

  const response = credential.response as AuthenticatorAttestationResponse;
  if (typeof response.getPublicKey !== "function") {
    throw new Error(
      "Browser liefert getPublicKey() nicht (moderner Chromium/Firefox/Edge erforderlich).",
    );
  }

  const spki = response.getPublicKey();
  if (!spki) {
    throw new Error("Der Authenticator hat keinen öffentlichen Schlüssel geliefert.");
  }

  const alg =
    typeof response.getPublicKeyAlgorithm === "function" ? response.getPublicKeyAlgorithm() : -7;
  const authData =
    typeof response.getAuthenticatorData === "function" ? response.getAuthenticatorData() : null;

  const payload: RegistrationVerifyPayload = {
    user_id: userId,
    id: credential.id,
    label,
    alg,
    clientDataJSON: bufToB64u(response.clientDataJSON),
    publicKeySpki: bufToB64u(spki),
    authenticatorData: authData ? bufToB64u(authData) : "",
    attestationObject: bufToB64u(response.attestationObject),
    ...(proofToken ? { passkey_proof_token: proofToken } : {}),
  };

  return apiFetch<PasskeyConfig>(PASSKEY_REGISTER_VERIFY_API, {
    method: "POST",
    body: payload,
    headers: proofToken ? { "x-passkey-proof": proofToken } : undefined,
  });
}

/* -------------------------------------------------------------------------- *
 * HITL proof (used to unlock destructive passkey operations)
 * -------------------------------------------------------------------------- */

interface HitlOptionsResponse {
  status?: string;
  required?: boolean;
  content_hash?: string;
  options?: {
    challenge: string;
    allowCredentials?: Array<{ id: string; type?: string; transports?: string[] }>;
    timeout?: number;
    rpId?: string;
    userVerification?: string;
  };
}

interface HitlVerifyResponse {
  status?: string;
  proof?: { proof_token?: string; content_hash?: string };
}

export interface HitlProof {
  required: boolean;
  verified: boolean;
  proofToken: string | null;
  contentHash?: string;
}

/**
 * Requests an assertion and returns a single-use proof token.
 *
 * `actionLabel` and `resource` are bound into the challenge — without them a
 * proof taken for one target could be replayed against another.
 */
export async function requirePasskeyProof(
  userId: string,
  category: string,
  actionLabel: string,
  resource: string,
  force = false,
  extra?: { contentHash?: string; taskId?: string; requestId?: string },
): Promise<HitlProof> {
  const optionsRes = await apiFetch<HitlOptionsResponse>(PASSKEY_HITL_OPTIONS_API, {
    method: "POST",
    body: {
      user_id: userId,
      category,
      action_label: actionLabel,
      resource: resource || userId,
      force,
      ...(extra?.contentHash ? { content_hash: extra.contentHash } : {}),
      ...(extra?.taskId ? { task_id: extra.taskId } : {}),
      ...(extra?.requestId ? { request_id: extra.requestId } : {}),
    },
  });

  if (!optionsRes.required) {
    return {
      required: false,
      verified: true,
      proofToken: null,
      contentHash: optionsRes.content_hash ?? extra?.contentHash,
    };
  }
  if (!optionsRes.options) {
    throw new Error("Passkey-Verifizierung erforderlich, aber keine Optionen erhalten.");
  }
  if (!isWebAuthnSupported()) {
    throw new Error("Passkey-Verifizierung erforderlich, aber WebAuthn wird hier nicht unterstützt.");
  }

  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: b64uToBuf(optionsRes.options.challenge),
    allowCredentials: (optionsRes.options.allowCredentials ?? []).map((cred) => ({
      id: b64uToBuf(cred.id),
      type: (cred.type ?? "public-key") as PublicKeyCredentialType,
      ...(cred.transports ? { transports: cred.transports as AuthenticatorTransport[] } : {}),
    })),
    timeout: optionsRes.options.timeout,
    userVerification: (optionsRes.options.userVerification ?? "preferred") as UserVerificationRequirement,
    ...(optionsRes.options.rpId ? { rpId: optionsRes.options.rpId } : {}),
  };

  const assertion = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
  if (!assertion) {
    throw new Error("Passkey-Verifizierung abgebrochen.");
  }

  const response = assertion.response as AuthenticatorAssertionResponse;
  const verified = await apiFetch<HitlVerifyResponse>(PASSKEY_HITL_VERIFY_API, {
    method: "POST",
    body: {
      user_id: userId,
      id: assertion.id,
      clientDataJSON: bufToB64u(response.clientDataJSON),
      authenticatorData: bufToB64u(response.authenticatorData),
      signature: bufToB64u(response.signature),
    },
  });

  return {
    required: true,
    verified: true,
    proofToken: verified.proof?.proof_token ?? null,
    contentHash: verified.proof?.content_hash ?? optionsRes.content_hash ?? extra?.contentHash,
  };
}
