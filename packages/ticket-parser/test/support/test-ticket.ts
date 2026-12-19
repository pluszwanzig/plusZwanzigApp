/** Decoded U_FLEX data matching the invented test ticket (fixtures/online-ticket.raw.txt), FCB 1.3 structure. */
export const FLEX = {
  issuingDetail: {
    securityProviderNum: 1080,
    issuerNum: 1080,
    issuingYear: 2027,
    issuingDay: 51, // 20.02.2027
    issuingTime: 1067, // 17:47 UTC = 18:47 CET
    issuerName: 'DB AG',
    issuerPNR: 'QX7T2KLM',
  },
  travelerDetail: { traveler: [{ firstName: 'Erika', lastName: 'Mustermann', ticketHolder: true }] },
  transportDocument: [
    {
      ticket: {
        openTicket: {
          fromStationNameUTF8: 'Köln Hbf',
          toStationNameUTF8: 'Münster(Westf)Hbf',
          validRegionDesc: 'Via: <1080>(SOL*W)*HA*DO*(LÜD/HAM*DT)',
          validRegion: [
            { trainLink: { trainIA5: 'IC2012', travelDate: 11, departureTime: 485, departureUTCOffset: -4 } },
          ],
          validFromDay: 11,
          validFromTime: 0,
          validUntilDay: 1,
          validUntilTime: 600,
          classCode: 'first',
          tariffs: [
            { numberOfPassengers: 1, tariffDesc: 'Sparpreis', reductionCard: [{ cardName: 'BC50' }] },
          ],
        },
      },
    },
  ],
};
