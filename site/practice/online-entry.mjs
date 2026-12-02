import { openInterview } from "../../shared/online-interview/panel.mjs";

export async function enableOnlineInterview(base, getContext) {
  const link = document.getElementById("online-interview");
  if (!link) return;
  const { hostedAccount } = await import(new URL("hosted-coach.js", base).href);
  const account = await hostedAccount;
  if (!account?.interviewEnabled) return;
  link.hidden = false;
  link.addEventListener("click", () => openInterview(account, getContext));
}
