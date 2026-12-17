import BuddyChatInterface from "@/components/buddy/BuddyChatInterface";

export const dynamic = "force-dynamic";

export default function BuddyPage() {
  return (
    <section className="space-y-4">
      <BuddyChatInterface />
    </section>
  );
}
