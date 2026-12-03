import type { AppEmojiName, EmojiRecord } from '@plugin/emoji-sync';
import { strings } from '../strings.ts';
import { Container } from './Container.ts';
import type { ColourResolvable } from './colours.ts';

export type StatusKind = 'success' | 'warning' | 'error' | 'loading' | 'info';

const STATUS_COLOUR: Record<StatusKind, ColourResolvable | null> = {
	success: 'Success',
	warning: 'Warning',
	error: 'Danger',
	loading: null,
	info: null,
};

const STATUS_EMOJI: Record<StatusKind, AppEmojiName> = {
	success: 'approve',
	warning: 'warning',
	error: 'deny',
	loading: 'loading',
	info: 'information',
};

export interface StatusMessageContent {
	title?: string;
	description?: string;
	footer?: string;
}

/**
 * A one-line answer with an emoji and a colour. The subclasses below set the
 * kind and whether only the user sees it, and the last argument overrides that.
 * It's still a `Container`, so `add…` calls work on it.
 */
export class StatusMessage extends Container {
	constructor(appEmojis: EmojiRecord, kind: StatusKind, message?: string | StatusMessageContent, ephemeral?: boolean) {
		super();
		this.setColor(STATUS_COLOUR[kind]);
		if (ephemeral !== undefined) this.setEphemeral(ephemeral);

		if (!message) return;

		const emoji = appEmojis[STATUS_EMOJI[kind]];

		const { title = strings.titles[kind], description, footer } = typeof message === 'string' ? { description: message } : message;
		const heading = `${emoji ?? ''} **${title}**`.trim();

		this.addText(description ? `${heading}\n${description}` : heading);
		if (footer) this.addSubtext(footer);
	}
}

/** Red, and only for the user. */
export class BotErrorMessage extends StatusMessage {
	constructor(appEmojis: EmojiRecord, message?: string | StatusMessageContent, ephemeral = true) {
		super(appEmojis, 'error', message, ephemeral);
	}

	/** What `middleware.ts` answers when permissions are missing. */
	static missingPermissions(appEmojis: EmojiRecord, missing: string[]) {
		return new this(appEmojis, strings.missingPermissions(missing));
	}
}

/** Green, and for everyone. */
export class BotSuccessMessage extends StatusMessage {
	constructor(appEmojis: EmojiRecord, message?: string | StatusMessageContent, ephemeral = false) {
		super(appEmojis, 'success', message, ephemeral);
	}
}

/** Yellow, and only for the user. */
export class BotWarningMessage extends StatusMessage {
	constructor(appEmojis: EmojiRecord, message?: string | StatusMessageContent, ephemeral = true) {
		super(appEmojis, 'warning', message, ephemeral);
	}
}

/** Shown while something takes a moment; `editReply` the real answer over it. */
export class BotLoadingMessage extends StatusMessage {
	constructor(appEmojis: EmojiRecord, message?: string | StatusMessageContent) {
		super(appEmojis, 'loading', message);
	}
}

/** No colour, and only for the user. */
export class BotInfoMessage extends StatusMessage {
	constructor(appEmojis: EmojiRecord, message?: string | StatusMessageContent, ephemeral = true) {
		super(appEmojis, 'info', message, ephemeral);
	}
}
