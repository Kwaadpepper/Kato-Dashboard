export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface Logger {
	readonly context?: string;
	withContext(context: string): Logger;
	log(level: LogLevel, message: string, ...args: unknown[]): void;
	debug(message: string, ...args: unknown[]): void;
	info(message: string, ...args: unknown[]): void;
	warn(message: string, ...args: unknown[]): void;
	error(message: string, ...args: unknown[]): void;
}

export class ConsoleLogger implements Logger {
	readonly context?: string;

	constructor(context?: string) {
		this.context = context;
	}

	withContext(context: string): Logger {
		return new ConsoleLogger(context);
	}

	log(level: LogLevel, message: string, ...args: unknown[]): void {
		const formatted = this.context ? `[${this.context}] ${message}` : message;
		switch (level) {
			case 'debug':
				console.debug(formatted, ...args);
				break;
			case 'info':
				console.info(formatted, ...args);
				break;
			case 'warn':
				console.warn(formatted, ...args);
				break;
			case 'error':
				console.error(formatted, ...args);
				break;
		}
	}

	debug(message: string, ...args: unknown[]): void {
		this.log('debug', message, ...args);
	}

	info(message: string, ...args: unknown[]): void {
		this.log('info', message, ...args);
	}

	warn(message: string, ...args: unknown[]): void {
		this.log('warn', message, ...args);
	}

	error(message: string, ...args: unknown[]): void {
		this.log('error', message, ...args);
	}
}

export const logger: Logger = new ConsoleLogger();
