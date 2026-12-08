import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';

const dirname =
	typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

// Two projects: Storybook story tests (browser, vitest addon) and plain
// node unit tests for pure libs (src/**/__tests__). `pnpm test` runs only
// the unit project; the storybook project is driven by the Storybook addon.
export default defineConfig({
	test: {
		projects: [
			{
				extends: true,
				plugins: [
					// Runs tests for the stories defined in the Storybook config.
					// https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
					storybookTest({
						configDir: path.join(dirname, '.storybook'),
					}),
				],
				test: {
					name: 'storybook',
					browser: {
						enabled: true,
						headless: true,
						provider: playwright({}),
						instances: [
							{
								browser: 'chromium',
							},
						],
					},
					setupFiles: ['.storybook/vitest.setup.ts'],
				},
			},
			{
				// Same `@/` alias as tsconfig, so unit tests can import components.
				resolve: { alias: { '@': path.join(dirname, 'src') } },
				test: {
					name: 'unit',
					include: ['src/**/__tests__/**/*.test.ts', 'src/**/__tests__/**/*.test.tsx'],
					environment: 'node',
				},
			},
		],
	},
});
