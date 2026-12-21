import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPartsActor } from "../../../lib/parts-network-access";
import PartsClient from "./parts-client";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Parts Stock | atASSET",
  robots: { index: false, follow: false },
};
export default async function PartsPage({ searchParams }: { searchParams: { list?: string } }) {
  if (searchParams.list) redirect("/dealer/parts/" + encodeURIComponent(searchParams.list));
  const actor = await getPartsActor();
  if (!actor) redirect("/dealer/login");
  return <PartsClient draftScope={actor.team ? 'team:'+actor.team.grant.id : 'user:'+actor.id+':'+(actor.staffId||'')} />;
}
