import PropTypes from "prop-types";

const OPTIONS = [
	["male", "Male"],
	["female", "Female"],
];

const GenderCheckbox = ({ onCheckboxChange, selectedGender }) => (
	<fieldset>
		<legend className='mb-1.5 text-sm font-medium'>Gender</legend>
		<div className='flex gap-6'>
			{OPTIONS.map(([value, label]) => (
				<label key={value} className='flex cursor-pointer items-center gap-2'>
					<input
						type='radio'
						name='gender'
						className='radio radio-sm'
						checked={selectedGender === value}
						onChange={() => onCheckboxChange(value)}
					/>
					{label}
				</label>
			))}
		</div>
	</fieldset>
);

GenderCheckbox.propTypes = {
	onCheckboxChange: PropTypes.func.isRequired,
	selectedGender: PropTypes.string.isRequired,
};

export default GenderCheckbox;
