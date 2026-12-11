"use client";

// AG LABS: Tom's settings, the same panel as the customer-service agent's:
// the avatar on top (it opens Personalizar), the AI he thinks with (shared
// with the agent), what he knows about the company and what he may do on
// his own (#47). Simple choices change in place.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Building2, Cpu, Pencil, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useAssistant } from "@/aglabs/assistant/context";
import { isConnected, loadAiConfigState, PROVIDER_NAMES, type AiConfigState } from "@/aglabs/agent/ai-config-client";
import { AssistantAvatar } from "./assistant-avatar";
import { AssistantStudioPanel } from "./assistant-studio";
import { AiConnect } from "./ai-connect";
import { COMPACT_TEXTAREA, Group, PanelHeader, Row } from "./settings-rows";
import {
  ABOUT_LABEL,
  ABOUT_MAX,
  ABOUT_PLACEHOLDER,
  COMPANY_NAME_LABEL,
  COMPANY_NAME_MAX,
  COMPANY_NAME_PLACEHOLDER,
} from "@/aglabs/company-copy";

type View = "main" | "look" | "ia" | "empresa";

const TITLES: Record<Exclude<View, "main">, string> = {
  look: "Personalizar",
  ia: "Inteligência",
  empresa: "Sobre a empresa",
};

export function TomSettings({ onClose }: { onClose: () => void }) {
  const { profile, save, attendant, agentName } = useAssistant();
  const [view, setView] = useState<View>("main");
  const [config, setConfig] = useState<AiConfigState | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The company name from the signup: the agents and Tom use it.
  const { account, canEditSettings, refreshProfile } = useAuth();
  const [companyName, setCompanyName] = useState<string | null>(null);
  const canRename = canEditSettings;

  // The AI row, read again whenever the panel comes back to its rows.
  useEffect(() => {
    if (view !== "main") return;
    let live = true;
    loadAiConfigState()
      .then((c) => live && setConfig(c))
      .catch(() => live && setConfig({ configured: false }));
    return () => {
      live = false;
    };
  }, [view]);

  const connected = isConnected(config);
  const brain = !config ? "" : !connected || !config.provider ? "Não conectada" : config.provider === "chatgpt" ? "ChatGPT" : PROVIDER_NAMES[config.provider];
  const summarySaved = profile.businessSummary;
  const summaryValue = summary ?? summarySaved;
  const summaryDirty = summaryValue.trim() !== summarySaved.trim();
  const nameSaved = account?.name ?? "";
  const nameValue = companyName ?? nameSaved;
  const nameDirty = canRename && nameValue.trim() !== nameSaved.trim() && nameValue.trim().length > 0;
  const autonomous = profile.autonomy === "internal";

  const back = () => {
    setSummary(null);
    setCompanyName(null);
    setView("main");
  };

  const persist = async (patch: Parameters<typeof save>[0], done?: string) => {
    setSaving(true);
    try {
      await save(patch);
      if (done) toast.success(done);
      return true;
    } catch (err) {
      console.error("[aglabs/assistant] settings save failed", err);
      toast.error("Não foi possível salvar. Tente de novo.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const renameCompany = async (name: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        toast.error(j?.error ?? "Não foi possível salvar o nome.");
        return false;
      }
      await refreshProfile();
      return true;
    } catch {
      toast.error("Sem conexão. Tente de novo.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader title={view === "main" ? "Configurações" : TITLES[view]} onBack={view === "main" ? undefined : back} onClose={onClose} />

      {view === "main" && (
        <div className="aglabs-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <div className="flex flex-col items-center gap-1 pt-5 pb-4">
            <button
              type="button"
              onClick={() => setView("look")}
              aria-label={`Personalizar ${profile.name}`}
              className="aglabs-avatar-host relative rounded-2xl"
            >
              <AssistantAvatar size={72} decorative />
              <span className="absolute -right-1 -bottom-1 flex size-6 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm">
                <Pencil className="size-3" />
              </span>
            </button>
            <p className="mt-2 text-sm font-semibold text-foreground">{profile.name}</p>
            <p className="text-xs text-muted-foreground">Seu assistente no CRM</p>
          </div>

          <Group title="Cérebro">
            <Row icon={Cpu} label="IA" value={brain} onClick={() => setView("ia")} />
          </Group>
          <Group title="Sabe">
            <Row
              icon={Building2}
              label="Sobre a empresa"
              onClick={() => setView("empresa")}
            />
          </Group>
          <Group title="Faz" caption="Quando uma opção está desligada, o Tom mostra um cartão para você confirmar. Ele só age a pedido.">
            <Row icon={Zap} label="Agir sozinho no interno">
              <Switch
                checked={autonomous}
                disabled={saving}
                onCheckedChange={(on) => void persist({ autonomy: on ? "internal" : "ask" })}
                aria-label="Agir sozinho no interno"
              />
            </Row>
            <Row icon={Zap} label="Enviar mensagens">
              <Switch checked={profile.autoSend} disabled={saving} onCheckedChange={(on) => void persist({ autoSend: on })} aria-label="Enviar mensagens" />
            </Row>
            <Row icon={Zap} label="Marcar ganho ou perdido">
              <Switch checked={profile.autoCloseDeal} disabled={saving} onCheckedChange={(on) => void persist({ autoCloseDeal: on })} aria-label="Marcar ganho ou perdido" />
            </Row>
          </Group>
        </div>
      )}

      {view === "look" && <AssistantStudioPanel onDone={back} />}

      {view === "ia" && (
        <div className="aglabs-scroll min-h-0 flex-1 overflow-y-auto p-4">
          <p className="mb-3 text-xs text-muted-foreground">
            {attendant.status === "managed"
              ? `${profile.name} usa esta IA. ${agentName} tem a própria, configurada pela AG LABS.`
              : `A mesma IA atende ${agentName} e ${profile.name}.`}
          </p>
          <AiConnect compact onConnected={() => void loadAiConfigState().then(setConfig).catch(() => undefined)} onDone={back} />
        </div>
      )}

      {view === "empresa" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="aglabs-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4">
            <Label htmlFor="aglabs-company-name">{COMPANY_NAME_LABEL}</Label>
            <Input
              id="aglabs-company-name"
              value={nameValue}
              maxLength={COMPANY_NAME_MAX}
              disabled={!canRename}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder={COMPANY_NAME_PLACEHOLDER}
              className="shrink-0"
            />
            <p className="mb-2 text-xs text-muted-foreground">
              O nome que os clientes conhecem{canRename ? "" : " (só administradores mudam)"}.
            </p>
            <Label htmlFor="aglabs-tom-about">{ABOUT_LABEL}</Label>
            <Textarea
              id="aglabs-tom-about"
              rows={3}
              value={summaryValue}
              maxLength={ABOUT_MAX}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={ABOUT_PLACEHOLDER}
              className={COMPACT_TEXTAREA}
            />
            <p className="text-xs text-muted-foreground">
              {profile.name} usa isso para sugerir respostas, menus e mensagens no tom do seu negócio.
            </p>
          </div>
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-3">
            {(summaryDirty || nameDirty) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSummary(null);
                  setCompanyName(null);
                }}
              >
                Desfazer
              </Button>
            )}
            <Button
              size="sm"
              disabled={!(summaryDirty || nameDirty) || saving}
              onClick={async () => {
                if (nameDirty && !(await renameCompany(nameValue.trim()))) return;
                if (summaryDirty && !(await persist({ businessSummary: summaryValue.trim() }))) return;
                toast.success("Salvo");
                back();
              }}
            >
              {saving ? "Salvando…" : "Salvar"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
