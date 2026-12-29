import { useState } from "react";
import PropTypes from "prop-types";

/**
 * Avatar with a local fallback.
 *
 * Tries the user's profilePic; if there isn't one — or the image fails to load,
 * which is what happens when an external avatar host goes down — it draws
 * initials on a colour derived from the name. No network required.
 */

// All dark enough to keep white initials readable (at least 4.5:1).
const COLORS = [
	"#0369a1", // sky
	"#7c3aed", // violet
	"#be185d", // pink
	"#c2410c", // orange
	"#047857", // emerald
	"#a16207", // yellow
	"#b91c1c", // red
	"#0f766e", // teal
	"#4f46e5", // indigo
];

// Same name always lands on the same colour.
const colorFor = (seed = "") => {
	let hash = 0;
	for (let i = 0; i < seed.length; i++) {
		hash = seed.charCodeAt(i) + ((hash << 5) - hash);
	}
	return COLORS[Math.abs(hash) % COLORS.length];
};

const initialsFor = (name = "") => {
	const words = name.trim().split(/\s+/).filter(Boolean);
	if (words.length === 0) return "?";
	if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
	return (words[0][0] + words[words.length - 1][0]).toUpperCase();
};

// Decorative: the person's name is always written next to it.
const Avatar = ({ src, name, isOnline = false, className = "h-11 w-11 text-sm" }) => {
	const [failed, setFailed] = useState(false);

	return (
		<div className={`${className} relative shrink-0`} aria-hidden='true'>
			{!src || failed ? (
				<div
					className='flex h-full w-full select-none items-center justify-center rounded-full font-semibold text-white'
					style={{ backgroundColor: colorFor(name) }}
				>
					{initialsFor(name)}
				</div>
			) : (
				<img
					src={src}
					alt=''
					className='h-full w-full rounded-full object-cover'
					onError={() => setFailed(true)}
				/>
			)}
			{isOnline && (
				<span className='absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-base-100 bg-success' />
			)}
		</div>
	);
};

Avatar.propTypes = {
	src: PropTypes.string,
	name: PropTypes.string,
	isOnline: PropTypes.bool,
	className: PropTypes.string,
};

export default Avatar;
