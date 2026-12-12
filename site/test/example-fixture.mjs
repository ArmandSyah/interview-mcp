// Serve deterministic case outputs without running candidate code in the browser test process.
export async function exampleFixture(context) {
  await exampleAccount(context);
  let pending;
  await context.route("**/api/examples", async route => {
    const {questionId, language, code} = route.request().postDataJSON();
    if (pending) await pending;
    let cases;
    if (questionId === "0015-delivery-hold-clusters")
      cases = [[], [], [], []].map(actual => ({actual}));
    else if (questionId === "0002-peak-signal-window") {
      const output = code.includes("Math.max") ? [7,-6,10]
        : code.includes("return 7") ? [7,7,7] : [3,-9,5];
      cases = output.map(actual => code.includes("throw new Error")
        ? {error:"cannot read input"} : {actual});
    } else throw Error("Missing example fixture for " + questionId);
    await route.fulfill({json:{language,questionId,cases}});
  });
  return () => {
    const {promise,resolve} = Promise.withResolvers();
    pending = promise;
    return () => { pending = undefined; resolve(); };
  };
}

export async function confirmExample(page) {
  await page.getByRole("dialog").getByRole("button",{name:"Run in isolated VM"}).click();
}

// Inject a different test account for each independent example. No provider requests leave the test.
export async function exampleAccount(context) {
  await context.route("**/api/code-runs?status", route => route.fulfill({json:{examples:true,submissions:true}}));
  await context.route("**/hosted-coach.js", route => route.fulfill({
    contentType:"application/javascript",
    body:`export const hostedAccount = async feature => {
      if (feature !== "interviewEnabled") return null;
      const owner = crypto.randomUUID();
      return {identity:async () => owner, exampleAuthorization:async () => ({owner, token:"test-session"})};
    };`,
  }));
}
