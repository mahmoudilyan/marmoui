/**
 * Where service requests go. There is no checkout: each CTA opens a prefilled
 * GitHub issue. Swap this one constant for a `mailto:` or booking link later;
 * `serviceRequestUrl` only appends `?title=` when the base is the GitHub
 * new-issue form.
 */
export const SERVICE_REQUEST_BASE_URL = 'https://github.com/mahmoudilyan/marmoui/issues/new';

export function serviceRequestUrl(serviceName: string): string {
	if (!SERVICE_REQUEST_BASE_URL.includes('/issues/new')) return SERVICE_REQUEST_BASE_URL;
	const title = `${serviceName} request`.replace(/ /g, '+');
	return `${SERVICE_REQUEST_BASE_URL}?title=${title}`;
}
