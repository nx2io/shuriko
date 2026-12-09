// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */

interface CountryFlagProps {
    code: string;
    size?: number;
    className?: string;
}

export function CountryFlag({
    code,
    size = 18,
    className = 'rounded-[4px] border border-border-subtle shrink-0 block',
}: CountryFlagProps) {
    const upper = code.toUpperCase();

    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 512 512"
            width={size}
            height={size}
            fill="none"
            aria-hidden="true"
            className={className}
        >
            {upper === 'CH' && (
                <>
                    <path fill="#d80027" d="M0 0h512v512H0z" />
                    <path fill="#eeeeee" d="M304 208h112v96H304v112h-96V304H96v-96h112V96h96z" />
                </>
            )}
            {upper === 'DE' && (
                <>
                    <path fill="#d80027" d="M0 136h512v240H0z" />
                    <path fill="#ffda44" d="M0 344h512v168H0z" />
                    <path fill="#333333" d="M0 0h512v168H0z" />
                </>
            )}
            {upper === 'GB' && (
                <>
                    <path fill="#0052b4" d="M0 0h512v512H0z" />
                    <path
                        fill="#eeeeee"
                        d="M464 512h48v-48L304 256 512 48V0h-48L256 208 48 0H0v48l208 208L0 464v48h48l208-208z"
                    />
                    <path
                        fill="#eeeeee"
                        d="M512 320V192H320V0H192v192H0v128h192v192h128V320z"
                    />
                    <path
                        fill="#d80027"
                        d="M512 288v-64H288V0h-64v224H0v64h224v224h64V288z"
                    />
                    <path
                        fill="#d80027"
                        d="M0 32V0l192 192h-32zm512 448v32L320 320h32zM32 512H0l192-192v32zM480 0h32L320 192v-32z"
                    />
                </>
            )}
            {upper === 'IS' && (
                <>
                    <path fill="#0052b4" d="M0 0h512v512H0z" />
                    <path
                        fill="#eeeeee"
                        d="M512 320V192H224V0H96v192H0v128h96v192h128V320z"
                    />
                    <path
                        fill="#d80027"
                        d="M512 288v-64H192V0h-64v224H0v64h128v224h64V288z"
                    />
                </>
            )}
            {upper === 'JP' && (
                <>
                    <path fill="#eeeeee" d="M0 0h512v512H0z" />
                    <path fill="#d80027" d="M256 368a112 112 0 1 0 0-224 112 112 0 0 0 0 224" />
                </>
            )}
            {upper === 'NL' && (
                <>
                    <path fill="#eeeeee" d="M0 136h512v240H0z" />
                    <path fill="#0052b4" d="M0 344h512v168H0z" />
                    <path fill="#a2001d" d="M0 0h512v168H0z" />
                </>
            )}
            {upper === 'RO' && (
                <>
                    <path fill="#ffda44" d="M376 0v512H136V0z" />
                    <path fill="#0052b4" d="M168 0v512H0V0z" />
                    <path fill="#d80027" d="M512 0v512H344V0z" />
                </>
            )}
            {upper === 'SE' && (
                <>
                    <path fill="#0052b4" d="M0 0h512v512H0z" />
                    <path
                        fill="#ffda44"
                        d="M512 288v-64H192V0h-64v224H0v64h128v224h64V288z"
                    />
                </>
            )}
            {upper === 'SG' && (
                <>
                    <path fill="#eeeeee" d="M0 204.9h512V512H0z" />
                    <path fill="#d80027" d="M0 0h512v256H0z" />
                    <path
                        fill="#eeeeee"
                        d="M83.5 128a78 78 0 0 1 61.2-76.1q-8.1-1.8-16.7-1.8a78 78 0 1 0 16.7 154A78 78 0 0 1 83.5 128m100.1-72.3 5.6 17H207l-14.5 10.5 5.5 17-14.5-10.5-14.4 10.5 5.5-17-14.5-10.5h18z"
                    />
                    <path
                        fill="#eeeeee"
                        d="m140.3 89 5.5 17h17.9l-14.5 10.6 5.5 17-14.4-10.5-14.5 10.5 5.5-17L117 106h17.8zm86.7 0 5.5 17h18L236 116.6l5.5 17L227 123l-14.4 10.5 5.5-17-14.5-10.6h17.9zm-16.7 50.1 5.6 17h17.8l-14.4 10.5 5.5 17-14.5-10.5-14.4 10.6 5.5-17-14.5-10.6h17.9zm-53.3 0 5.5 17h17.9l-14.5 10.5 5.5 17-14.4-10.5-14.5 10.6 5.5-17-14.4-10.6h17.8z"
                    />
                </>
            )}
            {upper === 'US' && (
                <>
                    <path fill="#eeeeee" d="M0 0h512v512H0z" />
                    <path
                        fill="#d80027"
                        d="M0 122.4V55.7h512v66.7zM0 256v-66.8h512V256zm0 133.6v-66.8h512v66.8zM0 512h512v-55.7H0z"
                    />
                    <path fill="#0052b4" d="M0 0h256v256H0z" />
                    <path
                        fill="#eeeeee"
                        d="M53.4 199.3h28l-22.7 16.4 8.7 26.6-22.6-16.4-22.6 16.4 8.7-26.6-22.6-16.4h27.9l8.6-26.5zm83.2 0h28l-22.7 16.4 8.7 26.6-22.6-16.4-22.6 16.4 8.6-26.6-22.5-16.4h27.9l8.6-26.5zm83.2 0h28L225 215.7l8.7 26.6-22.6-16.4-22.6 16.4 8.7-26.6-22.6-16.4h27.9l8.6-26.5zM53.4 116.1h28l-22.7 16.4 8.7 26.6-22.6-16.4L22.2 159l8.7-26.6L8.3 116h27.9l8.6-26.5zm83.2 0h28l-22.7 16.4 8.7 26.6-22.6-16.4-22.6 16.4 8.6-26.6-22.5-16.4h27.9l8.6-26.5zm83.2 0h28L225 132.5l8.7 26.6-22.6-16.4-22.6 16.4 8.7-26.6-22.6-16.4h27.9l8.6-26.5zM53.4 33h28L58.6 49.3 67.4 76 44.8 59.5 22.2 75.9 31 49.3 8.3 33h27.9l8.6-26.5zm83.2 0h28l-22.7 16.4 8.7 26.6-22.6-16.4-22.6 16.4 8.6-26.6-22.5-16.4h27.9L128 6.4zm83.2 0h28L225 49.3l8.7 26.6-22.6-16.4-22.6 16.4 8.7-26.6L174.7 33h27.9l8.6-26.5z"
                    />
                </>
            )}
        </svg>
    );
}

export default CountryFlag;
