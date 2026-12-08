/** @type {import('tailwindcss').Config} */
module.exports = {
	content: ['./src/**/*.{js,jsx,ts,tsx}'],
	theme: {
		extend: {
			colors: {
				background: 'var(--background)',
				foreground: 'var(--foreground)',
				primary: { DEFAULT: '#2563eb', foreground: '#ffffff' },
				muted: { DEFAULT: 'var(--muted)', foreground: 'var(--muted-foreground)' },
				destructive: '#dc2626',
				border: 'var(--border)',
			},
		},
	},
};
