import * as React from 'react';

/**
 * Roadmap voting needed a server (vote counts lived in a database behind
 * /api/roadmap/*). The site is now a static export, so voting is off: the
 * provider is a passthrough and the vote button renders nothing. Feedback goes
 * through GitHub issues instead (see `RoadmapAddIssueCallout`).
 *
 * Both exports are kept so existing MDX keeps compiling.
 */
export function RoadmapVotingProvider({ children }: { children: React.ReactNode }) {
	return <>{children}</>;
}

export function VoteButton(_props: { cardId: string; label?: string }) {
	return null;
}
