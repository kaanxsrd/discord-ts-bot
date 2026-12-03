import type { Attachment, GuildBasedChannel, GuildMember, Role, User } from 'discord.js';

export type Mentionable = User | Role;

export type OptionValue = string | number | boolean | User | GuildMember | GuildBasedChannel | Role | Attachment;

/** A command's option values. Slash and prefix both fill one, so a command can't tell which it got. */
export class OptionBag {
	constructor(
		private readonly values: Map<string, OptionValue>,
		private readonly members = new Map<string, GuildMember | null>(),
	) {}

	private get<T>(name: string, required: true): T;
	private get<T>(name: string, required?: boolean): T | null;
	private get<T>(name: string, required?: boolean): T | null {
		const value = this.values.get(name);

		if (value === undefined) {
			if (required) throw new Error(`Missing required option '${name}'`);
			return null;
		}

		return value as T;
	}

	getString(name: string, required: true): string;
	getString(name: string, required?: boolean): string | null;
	getString(name: string, required?: boolean) {
		return this.get<string>(name, required);
	}

	getInteger(name: string, required: true): number;
	getInteger(name: string, required?: boolean): number | null;
	getInteger(name: string, required?: boolean) {
		return this.get<number>(name, required);
	}

	getNumber(name: string, required: true): number;
	getNumber(name: string, required?: boolean): number | null;
	getNumber(name: string, required?: boolean) {
		return this.get<number>(name, required);
	}

	getBoolean(name: string, required: true): boolean;
	getBoolean(name: string, required?: boolean): boolean | null;
	getBoolean(name: string, required?: boolean) {
		return this.get<boolean>(name, required);
	}

	getUser(name: string, required: true): User;
	getUser(name: string, required?: boolean): User | null;
	getUser(name: string, required?: boolean) {
		return this.get<User>(name, required);
	}

	/** `null` when the user isn't in this server, so check before moderating. */
	getMember(name: string): GuildMember | null {
		return this.members.get(name) ?? null;
	}

	getChannel(name: string, required: true): GuildBasedChannel;
	getChannel(name: string, required?: boolean): GuildBasedChannel | null;
	getChannel(name: string, required?: boolean) {
		return this.get<GuildBasedChannel>(name, required);
	}

	getRole(name: string, required: true): Role;
	getRole(name: string, required?: boolean): Role | null;
	getRole(name: string, required?: boolean) {
		return this.get<Role>(name, required);
	}

	/** A user-or-role option. Call `getMember(name)` alongside it for the resolved member when it's a user. */
	getMentionable(name: string, required: true): Mentionable;
	getMentionable(name: string, required?: boolean): Mentionable | null;
	getMentionable(name: string, required?: boolean) {
		return this.get<Mentionable>(name, required);
	}

	getAttachment(name: string, required: true): Attachment;
	getAttachment(name: string, required?: boolean): Attachment | null;
	getAttachment(name: string, required?: boolean) {
		return this.get<Attachment>(name, required);
	}
}
