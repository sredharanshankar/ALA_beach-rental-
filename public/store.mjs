export const beaches = [
    "Besant Nagar Beach", "Thiruvanmiyur", "Kottivakkam Beach", "Neelankarai", "Palavakkam",
];

export const items = [
    {id:"chair", name:"Beach chair", asset:"chair", rate:65, contents:"1 beach chair", description:"A foldable beach chair with back support for a comfortable break by the shore.", stock:[1,0,0]},
    {id:"umbrella", name:"Beach umbrella", asset:"umbrella", rate:85, contents:"1 beach umbrella", description:"Make a shady spot for your beach day with a portable umbrella.", stock:[0,1,0]},
    {id:"mat", name:"Beach mat", asset:"mat", rate:60, contents:"1 beach mat", description:"A roll-up mat that gives you a clean spot to sit on the sand.", stock:[0,0,1]},
    {id:"regular", name:"Regular package", asset:"package", rate:135, contents:"1 mat + 1 chair", description:"For 1–2 people", stock:[1,0,1], package:true},
    {id:"medium", name:"Medium package", asset:"package", rate:185, contents:"1 mat + 2 chairs", description:"For 3–4 people", stock:[2,0,1], package:true},
    {id:"large", name:"Large package", asset:"package", rate:310, contents:"2 mats + 3 chairs + 1 umbrella", description:"For 6–7 people", stock:[3,1,2], package:true},
];

export const statuses = {
    reserved:"Ready for pickup", active:"Active", returnRequested:"Return requested",
    returned:"Returned", cancelled:"Cancelled",
};
export const paymentMethods = ["UPI", "Card", "Cash at station"];
export const findItem = id => items.find(item => item.id === id);
export const money = amount => "₹" + new Intl.NumberFormat("en-IN").format(amount);
export const rentalTotal = booking => findItem(booking.itemId).rate * booking.quantity * booking.hours;
export const returnCode = booking => booking.id.replace(/^ALA-/, "ALA-R");
export const isOpen = booking => ["reserved", "active", "returnRequested"].includes(booking.status);
export const normalizeCode = code => code.replace(/#/g, "").trim().toUpperCase();
export const bookingStatus = booking => booking.status === "reserved" && booking.method === "Cash at station"
    ? "Cash due at pickup" : statuses[booking.status];

const defaultInventory = () => Object.fromEntries(beaches.map(beach => [beach, [20, 10, 20]]));
const emptyState = () => ({
    profile: null,
    bookings: [],
    transactions: [],
    upis: [],
    issues: [],
    inventory: defaultInventory(),
});

export class Store {
    constructor(fetcher = globalThis.fetch.bind(globalThis)) {
        this.fetcher = fetcher;
        this.state = emptyState();
    }

    async request(url, options = {}) {
        const res = await this.fetcher(url, {
            credentials: "same-origin",
            cache: "no-store",
            ...options,
            headers: {
                ...(options.body ? {"Content-Type": "application/json"} : {}),
                ...(options.headers || {}),
            },
        });
        let data = null;
        try {
            data = await res.json();
        } catch {
            data = null;
        }
        if (!res.ok) {
            throw Error(data?.error || `Request failed (${res.status}).`);
        }
        if (data && "profile" in data) this.state = data;
        else if (data?.state) this.state = data.state;
        return data;
    }

    async init() {
        await this.request("/api/state");
    }

    get profile() { return this.state.profile; }
    get bookings() { return this.state.bookings ?? []; }
    get current() { return this.bookings.find(isOpen); }
    get transactions() { return this.state.transactions ?? []; }
    get upis() { return this.state.upis ?? []; }
    get issues() { return this.state.issues ?? []; }

    async signOut() {
        await this.request("/api/auth/logout", { method: "POST", body: "{}" });
    }

    async signUp({name, email, phone, password}) {
        await this.request("/api/auth/signup", {
            method: "POST",
            body: JSON.stringify({name, email, phone, password}),
        });
    }

    async signIn(email, password) {
        await this.request("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({email, password}),
        });
    }

    async signInByPhone(phone, password) {
        await this.request("/api/auth/phone-login", {
            method: "POST",
            body: JSON.stringify({phone, password}),
        });
    }

    available(beach, itemId) {
        const item = findItem(itemId);
        const inventory = this.state.inventory?.[beach];
        if (!item || !inventory) return 0;
        return Math.max(0, Math.min(...item.stock.flatMap((required, index) =>
            required ? [Math.floor(inventory[index] / required)] : [])));
    }

    async reserve({beach, itemId, quantity, hours, method}) {
        const data = await this.request("/api/bookings", {
            method: "POST",
            body: JSON.stringify({action: "reserve", beach, itemId, quantity, hours, method}),
        });
        return data.booking;
    }

    lookup(value) {
        const code = normalizeCode(value);
        return this.bookings.find(booking => booking.id === code || returnCode(booking) === code);
    }

    async pickup(code) {
        await this.request("/api/bookings", {
            method: "POST",
            body: JSON.stringify({action: "pickup", code}),
        });
    }

    async requestReturn(id) {
        await this.request("/api/bookings", {
            method: "POST",
            body: JSON.stringify({action: "requestReturn", id}),
        });
    }

    async confirmReturn(code) {
        await this.request("/api/bookings", {
            method: "POST",
            body: JSON.stringify({action: "confirmReturn", code}),
        });
    }

    async extend(id, hours, method) {
        await this.request("/api/bookings", {
            method: "POST",
            body: JSON.stringify({action: "extend", id, hours, method}),
        });
    }

    async refund(id) {
        await this.request("/api/bookings", {
            method: "POST",
            body: JSON.stringify({action: "refund", id}),
        });
    }

    async changeUpi(value, previous) {
        await this.request("/api/account", {
            method: "POST",
            body: JSON.stringify({action: "changeUpi", value, previous}),
        });
    }

    async removeUpi(upi) {
        await this.request("/api/account", {
            method: "POST",
            body: JSON.stringify({action: "removeUpi", upi}),
        });
    }

    async saveReview(rating, message) {
        await this.request("/api/account", {
            method: "POST",
            body: JSON.stringify({action: "saveReview", rating, message}),
        });
    }

    async reportIssue(kind, message) {
        await this.request("/api/account", {
            method: "POST",
            body: JSON.stringify({action: "reportIssue", kind, message}),
        });
    }
}
