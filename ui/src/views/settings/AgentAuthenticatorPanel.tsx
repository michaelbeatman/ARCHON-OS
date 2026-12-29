import { useCallback, useEffect, useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { Badge, Button, Select } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { needsPasskey } from "@/lib/api/decisionProof";
import { requirePasskeyProof } from "./webauthn";
import { CheckRow, Field } from "./SettingsKit";

interface AuthenticatorPolicy {
  profile: string;
  level: number;
  label: string;
  description: string;
  hardware_key_only: boolean;
  authenticator_attachment: string;
  effective_categories: string[];
}

const PROFILE_OPTIONS = [
  { value: "off", label: "Stufe 0 · Off (nur Grundschutz)" },
  { value: "guard", label: "Stufe 1 · Guard (High-Risk — Empfohlen)" },
  { value: "strict", label: "Stufe 2 · Strict (Zero-Trust)" },
  { value: "paranoid", label: "Stufe 3 · Paranoid (jede Freigabe)" },
];

export function AgentAuthenticatorPanel() {
  const [policy, setPolicy] = useState<AuthenticatorPolicy | null>(null);
  const [profile, setProfile] = useState("guard");
  const [hwOnly, setHwOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ policy?: AuthenticatorPolicy }>(
        "/api/auth/agent-authenticator/policy",
      );
      if (res.policy) {
        setPolicy(res.policy);
        setProfile(res.policy.profile);
        setHwOnly(Boolean(res.policy.hardware_key_only));
      }
    } catch {
      // Optional panel: keep defaults visible when offline
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onSave = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const send = (proofToken?: string | null) =>
        apiFetch<{ policy?: AuthenticatorPolicy }>("/api/auth/agent-authenticator/policy", {
          method: "POST",
          body: { profile, hardware_key_only: hwOnly },
          headers: proofToken ? { "x-passkey-proof": proofToken } : undefined,
        });
      const res = await send().catch(async (err: unknown) => {
        // Schutz senken verlangt selbst den Passkey.
        if (!needsPasskey(err)) throw err;
        const me = await apiFetch<{ user?: { id?: string; username?: string } }>("/api/auth/me");
        const uid = String(me.user?.id || me.user?.username || "").trim();
        const proof = await requirePasskeyProof(uid, "system", "Schutzstufe senken", uid, true);
        return send(proof.proofToken);
      });
      if (res.policy) setPolicy(res.policy);
      setNotice("M66 Hardware-Schutzprofil gespeichert.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-4 space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
          <KeyRound className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          <span>Agent Authenticator · FIDO2 Dynamic Linking (M66)</span>
        </div>
        <Badge tone={hwOnly ? "accent" : "info"}>
          {hwOnly ? "USB / NFC Hardware-Key" : "FIDO2 (USB/NFC + Passkey)"}
        </Badge>
      </div>

      <p className="text-xs leading-snug text-[var(--text-muted)]">
        Legt fest, welche Freigaben deinen Passkey oder Hardware-Schlüssel brauchen. Ablehnen geht immer ohne. Freigaben mit
        Schlüssel gehen nicht über Telegram, und jede Adresse, unter der du Archon öffnest, braucht einen eigenen Passkey.
      </p>

      <Field label="Schutzstufe für Freigaben" htmlFor="m66-profile">
        <Select
          id="m66-profile"
          value={profile}
          onChange={(e) => setProfile(e.target.value)}
        >
          {PROFILE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>
      </Field>

      <CheckRow
        id="m66-hardware-key-only"
        checked={hwOnly}
        onChange={setHwOnly}
        label="Nur physische USB-/NFC-Hardware-Keys erzwingen (YubiKey, Nitrokey, SoloKey)"
        hint="Windows Hello und Handy-Passkeys gelten dann nicht mehr. Geht erst, wenn ein geprüfter Hardware-Schlüssel registriert ist."
      />

      {policy?.description && (
        <p className="text-xs font-mono font-sans! text-[var(--text-secondary)]">{policy.description}</p>
      )}
      {notice && <p className="text-xs font-medium text-[var(--status-success)]">{notice}</p>}
      {error && <p className="text-xs font-medium text-[var(--status-danger)]">{error}</p>}

      <div className="flex items-center justify-end">
        <Button size="sm" variant="primary" onClick={() => void onSave()} disabled={saving}>
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{saving ? "Speichert..." : "Schutzprofil speichern"}</span>
        </Button>
      </div>
    </div>
  );
}
