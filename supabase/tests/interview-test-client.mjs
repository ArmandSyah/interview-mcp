const url = new URL('/functions/v1/interview-session', process.env.SUPABASE_URL);
const accessToken = process.env.INTERVIEW_TEST_ACCESS_TOKEN;
const anonKey = process.env.SUPABASE_ANON_KEY;
if (!accessToken || !anonKey) {
  throw new Error('Provide a test account access token and Supabase anon key.');
}

export async function send(command) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(60000),
  });
  const body = await response.text();
  if (response.status !== 200) {
    throw new Error(
      `${command.action} returned HTTP ${response.status}: ${body.slice(0, 200) || '(empty body)'}`,
    );
  }
  return JSON.parse(body);
}
