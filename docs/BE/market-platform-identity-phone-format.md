# Identity Phone Format

Identity phone numbers are stored in canonical international form:

`+20` followed by the Egyptian mobile number without its national trunk `0`,
for example `+201012345678`.

Inputs may use the national form (`01012345678`), international `+20` form
(`+201012345678`), or international dialing form (`00201012345678`). Whitespace
is removed before validation. The remaining digits must identify an Egyptian
mobile prefix `010`, `011`, `012`, or `015` and contain the expected eight
subscriber digits. The same normalization is applied at registration, login,
phone verification, password reset, and order linking.
