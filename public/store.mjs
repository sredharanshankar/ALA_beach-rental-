export const beaches = [
    "Besant Nagar Beach", "Thiruvanmiyur", "Kottivakkam Beach", "Neelankarai", "Palavakkam",
];

export const items = [
    {id:"chair", name:"Beach chair", asset:"chair", rate:75, contents:"1 beach chair", description:"A foldable beach chair with back support for a comfortable break by the shore.", stock:[1,0,0]},
    {id:"umbrella", name:"Beach umbrella", asset:"umbrella", rate:100, contents:"1 beach umbrella", description:"Make a shady spot for your beach day with a portable umbrella.", stock:[0,1,0]},
    {id:"mat", name:"Beach mat", asset:"mat", rate:70, contents:"1 beach mat", description:"A roll-up mat that gives you a clean spot to sit on the sand.", stock:[0,0,1]},
    {id:"regular", name:"Regular package", asset:"package", rate:155, contents:"1 mat + 1 chair", description:"For 1–2 people", stock:[1,0,1], package:true},
    {id:"medium", name:"Medium package", asset:"package", rate:210, contents:"1 mat + 2 chairs", description:"For 3–4 people", stock:[2,0,1], package:true},
    {id:"large", name:"Large package", asset:"package", rate:350, contents:"2 mats + 3 chairs + 1 umbrella", description:"For 6–7 people", stock:[3,1,2], package:true},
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
const normalizeEmail = email => email.trim().toLowerCase();
const normalizePhone = phone => phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
const namespace = "ala-rentals-web-v1";
const empty = () => ({profiles:{}, session:"", nextBooking:408});

async function passwordDigest(password, salt) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const hash = await crypto.subtle.deriveBits({
        name:"PBKDF2", hash:"SHA-256", salt:Uint8Array.from(salt), iterations:160000,
    }, key, 256);
    return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, "0")).join("");
}

function profile(name, email, phone, salt, hash) {
    return {name,email,phone,salt,hash,bookings:[],transactions:[],upis:[],reviews:[],issues:[]};
}

function signedInProfile(snapshot) {
    const person = snapshot.profiles[snapshot.session];
    return person?.email && person.hash && person.email === snapshot.session ? person : undefined;
}

export class Store {
    constructor(storage = globalThis.localStorage) {
        this.storage = storage;
    }

    read() {
        const saved = this.storage.getItem(namespace);
        return saved ? JSON.parse(saved) : empty();
    }

    update(change) {
        const snapshot = this.read();
        const result = change(snapshot, signedInProfile(snapshot));
        this.storage.setItem(namespace, JSON.stringify(snapshot));
        return result;
    }

    updateProfile(change) {
        return this.update((snapshot, person) => {
            if (!person) throw Error("Log in to use the rental service.");
            return change(person, snapshot);
        });
    }

    get profile() { return signedInProfile(this.read()); }

    get bookings() { return [...(this.profile?.bookings ?? [])].reverse(); }
    get current() { return this.bookings.find(isOpen); }
    get transactions() { return [...(this.profile?.transactions ?? [])].reverse(); }
    get upis() { return this.profile?.upis ?? []; }
    get issues() { return [...(this.profile?.issues ?? [])].reverse(); }

    signOut() { this.update(snapshot => { snapshot.session = ""; }); }

    async signUp({name, email, phone, password}) {
        const account = normalizeEmail(email);
        const mobile = normalizePhone(phone);
        if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account)
            || !/^\d{10}$/.test(mobile) || password.length < 6) {
            throw Error("Enter a name, valid email, 10-digit mobile number, and a password with at least six characters.");
        }
        const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)));
        const hash = await passwordDigest(password, salt);
        this.update(snapshot => {
            if (snapshot.profiles[account]) throw Error("An account already uses this email.");
            if (Object.values(snapshot.profiles).some(person => person.phone === mobile)) {
                throw Error("An account already uses this mobile number.");
            }
            snapshot.profiles[account] = profile(name.trim(), account, mobile, salt, hash);
            snapshot.session = account;
        });
    }

    async signIn(email, password) {
        const account = normalizeEmail(email);
        const person = this.read().profiles[account];
        if (!person?.hash || await passwordDigest(password, person.salt) !== person.hash) {
            throw Error("Check your email and password, or create a profile in this browser first.");
        }
        this.update(snapshot => { snapshot.session = account; });
    }

    async signInByPhone(phone, password) {
        const mobile = normalizePhone(phone);
        const person = Object.values(this.read().profiles).find(account => account.hash && account.phone === mobile);
        if (!person) throw Error("Check your mobile number and password, or create a profile in this browser first.");
        await this.signIn(person.email, password);
    }

    available(beach, itemId, snapshot = this.read()) {
        const item = findItem(itemId);
        if (!item || !beaches.includes(beach)) return 0;
        const inventory = [20, 10, 20];
        for (const person of Object.values(snapshot.profiles)) {
            if (!person.email || !person.hash) continue;
            for (const booking of person.bookings.filter(entry => entry.beach === beach && isOpen(entry))) {
                findItem(booking.itemId).stock.forEach((used, index) => {
                    inventory[index] -= used * booking.quantity;
                });
            }
        }
        return Math.max(0, Math.min(...item.stock.flatMap((required, index) =>
            required ? [Math.floor(inventory[index] / required)] : [])));
    }

    reserve({beach, itemId, quantity, hours, method}) {
        return this.updateProfile((person, snapshot) => {
            if (person.bookings.some(isOpen)) throw Error("You already have a current booking. Open My rentals to manage it.");
            if (!findItem(itemId) || !beaches.includes(beach) || !paymentMethods.includes(method)
                || !Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(hours) || hours < 1 || hours > 8) {
                throw Error("Choose equipment, a quantity, and a rental duration.");
            }
            if (quantity > this.available(beach, itemId, snapshot)) throw Error("That quantity is no longer available.");
            const booking = {
                id:"ALA-" + snapshot.nextBooking++, beach, itemId, quantity, hours, method,
                status:"reserved", paid:0, start:null, end:null, created:Date.now(), refundRequested:false,
            };
            const total = rentalTotal(booking);
            if (method !== "Cash at station") booking.paid = total;
            person.bookings.push(booking);
            this.record(person, booking, "Booking payment", total, method === "Cash at station" ? "Due at pickup" : "Paid", method);
            return booking;
        });
    }

    lookup(value) {
        const code = normalizeCode(value);
        return this.bookings.find(booking => booking.id === code || returnCode(booking) === code);
    }

    pickup(value) {
        const code = normalizeCode(value);
        return this.mutateBooking(code, (person, booking) => {
            if (booking.status !== "reserved") throw Error("This booking is no longer awaiting pickup.");
            booking.status = "active";
            booking.start = Date.now();
            booking.end = booking.start + booking.hours * 3600000;
            this.settleCash(person, booking);
        });
    }

    requestReturn(id) {
        return this.mutateBooking(id, (_, booking) => {
            if (booking.status !== "active") throw Error("Only an active booking can be returned.");
            booking.status = "returnRequested";
        });
    }

    confirmReturn(value) {
        const code = normalizeCode(value);
        const booking = this.lookup(code);
        if (!booking || code !== returnCode(booking)) throw Error("Verify the separate return code first.");
        return this.mutateBooking(booking.id, (person, current) => {
            if (current.status !== "returnRequested") throw Error("The visitor must request a return first.");
            current.status = "returned";
            this.settleCash(person, current);
        });
    }

    extend(id, hours, method) {
        return this.mutateBooking(id, (person, booking) => {
            if (booking.status !== "active" || booking.end <= Date.now()) throw Error("This rental cannot be extended.");
            if (!paymentMethods.includes(method) || !Number.isInteger(hours) || hours < 1 || booking.hours + hours > 8) {
                throw Error("Choose extra time within the eight-hour limit.");
            }
            const amount = findItem(booking.itemId).rate * booking.quantity * hours;
            booking.hours += hours;
            booking.end += hours * 3600000;
            if (method !== "Cash at station") booking.paid += amount;
            this.record(person, booking, "Rental extension", amount, method === "Cash at station" ? "Due at return" : "Paid", method);
        });
    }

    refund(id) {
        return this.mutateBooking(id, (person, booking) => {
            if (booking.status === "reserved") {
                booking.status = "cancelled";
                for (const transaction of person.transactions.filter(entry => entry.bookingId === id && entry.status === "Due at pickup")) {
                    transaction.status = "Cancelled";
                }
                if (booking.paid) this.record(person, booking, "Booking refund", -booking.paid, "Refunded", booking.method);
            } else if (booking.status === "returned" && booking.paid > 0 && !booking.refundRequested) {
                booking.refundRequested = true;
                this.record(person, booking, "Refund request", booking.paid, "Refund requested", booking.method);
            } else {
                throw Error("This booking is no longer eligible for a refund.");
            }
        });
    }

    changeUpi(value, previous) {
        const upi = value.trim();
        if (!/^[A-Za-z0-9._-]{2,99}@[A-Za-z0-9.-]{2,40}$/.test(upi)) throw Error("Enter a UPI ID like name@bank.");
        this.updateProfile(person => {
            if (person.upis.some(entry => entry !== previous && entry.toLowerCase() === upi.toLowerCase())) {
                throw Error("That UPI ID is already saved.");
            }
            person.upis = previous ? person.upis.map(entry => entry === previous ? upi : entry) : [...person.upis, upi];
        });
    }

    removeUpi(upi) {
        this.updateProfile(person => { person.upis = person.upis.filter(entry => entry !== upi); });
    }

    saveReview(rating, message) {
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw Error("Choose a star rating.");
        this.updateProfile(person => { person.reviews.push({rating, message:message.trim(), date:Date.now()}); });
    }

    reportIssue(kind, message) {
        if (!message.trim()) throw Error("Describe the issue so the station team has the details.");
        this.updateProfile(person => { person.issues.push({kind, message:message.trim(), date:Date.now()}); });
    }

    mutateBooking(id, action) {
        return this.updateProfile(person => {
            const booking = person.bookings.find(entry => entry.id === id);
            if (!booking) throw Error("Booking not found in this profile.");
            action(person, booking);
            return booking;
        });
    }

    record(person, booking, title, amount, status, method) {
        person.transactions.push({bookingId:booking.id, title, amount, status, method, beach:booking.beach, date:Date.now()});
    }

    settleCash(person, booking) {
        for (const transaction of person.transactions.filter(entry => entry.bookingId === booking.id && entry.status.startsWith("Due at "))) {
            booking.paid += transaction.amount;
            transaction.status = "Paid";
        }
    }
}
