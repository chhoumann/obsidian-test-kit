import moment from "moment";
import type * as Obsidian from "obsidian";

// Keep the kit's deterministic UTC default while supporting Moment's calendar
// arithmetic, format tokens and static helpers.
function utc(...args: Parameters<typeof moment.utc>) {
	const date = moment.utc(...args);
	const format = date.format.bind(date);
	date.format = (pattern = "YYYY-MM-DD") => format(pattern);
	for (const method of ["add", "subtract"] as const) {
		const apply = date[method].bind(date);
		date[method] = new Proxy(apply, {
			apply(target, receiver, args) {
				const unit = args[1];
				if (typeof unit === "string" && !moment.normalizeUnits(unit as moment.unitOfTime.All))
					throw new Error("Unsupported moment unit: " + unit);
				return Reflect.apply(target, receiver, args);
			},
		});
	}
	return date;
}
export type MomentFactory = typeof Obsidian.moment & typeof Obsidian.moment.utc;
export const createMoment: MomentFactory = Object.assign(utc, moment, { default: moment });
