"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAssistant } from "@/aglabs/assistant/context";
import { TomConnect } from "@/aglabs/components/tom-connect";

export default function TomAiConnectionPage() {
  const { profile } = useAssistant();
  const router = useRouter();

  return (
    <div className="flex flex-col">
      <Link href="/assistente" className="flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Voltar para {profile.name}
      </Link>
      <TomConnect onDone={() => router.push("/assistente")} />
    </div>
  );
}
