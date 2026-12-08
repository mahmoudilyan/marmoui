// marmo-drift-ignore-file -- the FAQ quotes drift values (bg-indigo-600, p-[28px]) as text, not styling
/**
 * Home page FAQ: the top objections from the messaging deck (v2 §7, §8.2
 * item 10), written for founders whose app an agent built.
 * Plain data, so the server page can build FAQPage JSON-LD from the same list
 * the client accordion renders. Audit terms must match services/page.tsx.
 */
export const HOME_FAQS = [
	{
		q: "I'm not a designer. Will I even understand the report?",
		a: 'Yes. Every finding is one line of code with its fix next to it: bg-indigo-600 → bg-primary, p-[28px] → p-7, <button> → <Button>. Your agent can work through the list for you.',
	},
	{
		q: 'Why not just ask Claude to make it consistent?',
		a: 'Try it, and then run the free scan. The agent fixes the screen in front of it and drifts on the next one. Marmo gives it your tokens before it writes and checks every file after.',
	},
	{
		q: '$290 for a report?',
		a: "It's a fixed price, delivered in 3 business days, and it includes a year of Drift Gate Pro ($190 on its own). You get a ranked fix list with a file reference for every finding and a draft DESIGN.md. If the report has no finding you can act on, you get a full refund.",
	},
	{
		q: 'Do I have to give you my code?',
		a: 'For the audit, read access to one repository, or a sample of it, after the scope is agreed in writing. Never send credentials. Or skip the audit: the free scan runs on your machine and nothing leaves it.',
	},
	{
		q: 'Does it work with Cursor and Codex?',
		a: 'Yes, through the CLI, DRIFT.md and the GitHub Action. npx marmoui init sets up the MCP for both. The in-agent hook, which makes the agent fix drift before it says done, is Claude Code only today.',
	},
];
