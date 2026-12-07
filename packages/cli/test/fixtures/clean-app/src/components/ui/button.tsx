import * as React from 'react';

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' };

export function Button({ variant = 'primary', className = '', ...props }: ButtonProps) {
	const base = 'inline-flex items-center rounded-md px-4 py-2 text-sm font-medium';
	const styles = variant === 'primary' ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'hover:bg-muted';
	return <button className={`${base} ${styles} ${className}`} {...props} />;
}
