import { redirect } from "next/navigation";

export default async function TeamIndex({ params }: { params: Promise<{ clientId: string; teamId: string }> }) {
  const { clientId, teamId } = await params;
  redirect(`/t/${clientId}/${teamId}/issues`);
}
