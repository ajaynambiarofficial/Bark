export interface GuideFaq {
  id: string;
  category: string;
  question: string;
  answer: string;
  active: boolean;
}

export const defaultGuideFaqs: GuideFaq[] = [
  { id: "package-inclusions", category: "Packages", question: "Where can I check what a package includes?", answer: "Open Packages in the guide and review the package details, eligible pet age, inclusions, and any listed perk. Confirm eligibility and availability with the clinic before promising a package.", active: true },
  { id: "package-validity", category: "Packages", question: "How long are wellness packages valid?", answer: "The First Shield and Lifelong Wellness package groups are listed as valid for one year from the date of purchase. Check the package details and confirm the terms with the clinic.", active: true },
  { id: "service-categories", category: "Services", question: "Which clinic services are listed in the guide?", answer: "The service reference includes consultation, vaccination, grooming, procedures, surgery, and laboratory categories. Use Services to browse the current entries.", active: true },
  { id: "current-prices", category: "Services", question: "Are the prices and availability guaranteed to be current?", answer: "No. The guide is a reference and does not centrally validate live pricing or clinic availability. Confirm both with the responsible clinic before sharing a commitment.", active: true },
  { id: "clinic-contacts", category: "Clinics", question: "How do I find a clinic’s contact details?", answer: "Open Clinic POC to search listed clinic contacts, or Clinic Location to find an address. Find a Clinic provides a map search; you can search by place manually if you do not enable location access.", active: true },
  { id: "missing-clinic", category: "Clinics", question: "What should I do if a clinic is missing from the list?", answer: "The guide only shows its listed clinic information. Check with your manager or the responsible team to confirm the correct contact details.", active: true },
  { id: "available-brochures", category: "Brochures", question: "Which brochures are available?", answer: "The guide lists Wellness & Vaccination, Surgery, and Grooming brochures. Use View to open a brochure in a new tab or Download to save a copy.", active: true },
  { id: "discount-approval", category: "Offers", question: "Can I promise a discount shown or expected in the guide?", answer: "Confirm approved offer terms with your manager. The Discounts section may be empty, and the guide does not validate discount eligibility.", active: true },
  { id: "guide-search", category: "Navigation", question: "Can I search within the guide?", answer: "Use the search field within Packages, Services, Clinic POC, or Clinic Location to filter that section’s listed information.", active: true },
];
