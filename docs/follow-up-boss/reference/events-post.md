Source: https://docs.followupboss.com/reference/events-post

---
updatedAt: 2026-11-10T14:09:04.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /events

Send in a lead or an event related to a lead.

You can notify Follow Up Boss when certain events occur on your website or system. For example: A user fills out a registration form on an IDX website, sends an inquiry about a property or submits a Contact Us form.

> 👍 Sending Leads and Activity
>
> This endpoint is the **only** correct option to send leads and their activity to Follow Up Boss from an IDX website, real estate portal, your custom website, or any other lead source.

> 🚧 Action Plan and Automation Triggers
>
> New leads created by POST `/v1/events` will only trigger **action plans** if they are of the following types: `Registration`, `Seller Inquiry`, `Property Inquiry`, `General Inquiry` or  `Visited Open House`.
>
> **Automations** will only be triggered on `Registration`, `Property Inquiry`, `Seller Inquiry`, and `General Inquiry` types.
>
> ("Inquiry" is a shorthand type for convenience, it will be automatically converted into "Property Inquiry" if property section is included in the request or "General Inquiry" otherwise.)

> 🚧 Missing Response Body
>
> If you receive a `204` response with no response body, this indicates that the lead flow associated with this source has been archived and ignored.

> 📘 Person ID
>
> Providing an ID in the Person object will ensure that an existing contact is used to link to the event based on a direct match instead of name and email. Utilizing this can help prevent duplicate and/or new contacts being created.
>
> If a Person is provided and not found, this will return a `404`.

> 📘 Response Data
>
> The response for `v1/events` is nearly identical to the response received from the `v1/people` request for the same contact. This is because leads are created from this endpoint in order for contact deduplication to occur and the appropriate action plans/automations to fire. This may cause some confusion when sending a new event for a pre-existing lead, as the response data is representative of the lead, *not* the event itself.

> 📘 Custom Fields
>
> If the account has custom fields defined you can also set these when sending in an event. You can use the [customFields endpoint](https://docs.followupboss.com/docs/customfields-get) to see which custom fields are available in the current account.

> 📘 Status Codes
>
> It is important to pay attention to the status codes returned from this call. If a `200` status code is returned, the event was created successfully and a person was updated if that information was provided. If `201` is returned, that means that a new person was created along with the event as well.

> 📘 Campaigns
>
> In order to send a campaign and have it appear in the marketing reports, the `campaign` object is required. The `source` field within the `campaign` object is a **required** field if this object is being sent in.

# OpenAPI definition

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "api-settings",
    "version": "1.0"
  },
  "servers": [
    {
      "url": "https://api.followupboss.com/v1"
    }
  ],
  "components": {
    "securitySchemes": {
      "sec0": {
        "type": "http",
        "scheme": "basic"
      }
    }
  },
  "security": [
    {
      "sec0": []
    }
  ],
  "paths": {
    "/events": {
      "post": {
        "summary": "/events",
        "description": "Send in a lead or an event related to a lead.",
        "operationId": "events-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "source": {
                    "type": "string",
                    "description": "The name of the lead source."
                  },
                  "system": {
                    "type": "string",
                    "description": "The name of the system used in providing leads."
                  },
                  "type": {
                    "type": "string",
                    "description": "The type of event. Currently one of `Registration`, `Inquiry`, `Seller Inquiry`, `Property Inquiry`, `General Inquiry`, `Viewed Property`, `Saved Property`, `Visited Website`, `Incoming Call`, `Unsubscribed`, `Property Search`, `Saved Property Search`, `Visited Open House` or `Viewed Page`."
                  },
                  "message": {
                    "type": "string",
                    "description": "A message from the user about this inquiry."
                  },
                  "description": {
                    "type": "string",
                    "description": "Any additional information about this inquiry."
                  },
                  "person": {
                    "properties": {
                      "id": {
                        "type": "integer",
                        "description": "The ID of the person the event corresponds to (optional).",
                        "format": "int32"
                      },
                      "firstName": {
                        "type": "string",
                        "description": "The first/given name of the person."
                      },
                      "lastName": {
                        "type": "string",
                        "description": "The last/family name of the person."
                      },
                      "stage": {
                        "type": "string",
                        "description": "The stage of the person. (e.g., `Lead` or `Trash` See stages API endpoint for more options.)"
                      },
                      "source": {
                        "type": "string",
                        "description": "The source of the lead."
                      },
                      "sourceUrl": {
                        "type": "string",
                        "description": "This is a direct link to the information about a person at the lead provider."
                      },
                      "contacted": {
                        "type": "boolean",
                        "description": "Sets whether the person has been contacted or not.",
                        "default": false
                      },
                      "price": {
                        "type": "integer",
                        "description": "The estimated sell/buy price for this person.",
                        "format": "int32"
                      },
                      "assignedTo": {
                        "type": "string",
                        "description": "Full name of the agent to assign to this person."
                      },
                      "assignedLenderName": {
                        "type": "string",
                        "description": "Full name of the lender to assign to this person."
                      },
                      "assignedUserId": {
                        "type": "integer",
                        "description": "ID of the agent assigned to this person.",
                        "format": "int32"
                      },
                      "assignedLenderId": {
                        "type": "integer",
                        "description": "ID of the lender assigned to this person.",
                        "format": "int32"
                      },
                      "emails": {
                        "type": "array",
                        "description": "A list of email addresses associated with this person.",
                        "items": {
                          "properties": {
                            "value": {
                              "type": "string",
                              "description": "The email address."
                            },
                            "type": {
                              "type": "string",
                              "description": "The type of email address. (e.g., \"work\", \"home\")"
                            }
                          },
                          "type": "object"
                        }
                      },
                      "phones": {
                        "type": "array",
                        "description": "A list of phone numbers associated with the person.",
                        "items": {
                          "properties": {
                            "value": {
                              "type": "string",
                              "description": "The phone number. (e.g., 888-555-1234)."
                            },
                            "type": {
                              "type": "string",
                              "description": "Type of number. (e.g., \"mobile\", \"home\", \"fax\", etc.)"
                            }
                          },
                          "type": "object"
                        }
                      },
                      "addresses": {
                        "type": "array",
                        "description": "A list of addresses associated with the person (this is the address where this person can be contacted, it is not the address of a property this person may be interested in selling or buying).",
                        "items": {
                          "properties": {
                            "type": {
                              "type": "string",
                              "description": "The address type. (e.g., \"home\", \"work\", \"mailing\", \"investment\", etc.)",
                              "default": "home"
                            },
                            "street": {
                              "type": "string",
                              "description": "Street address. (e.g., \"3595 South Higuera St., Suite B\")"
                            },
                            "city": {
                              "type": "string",
                              "description": "City name."
                            },
                            "state": {
                              "type": "string",
                              "description": "Abbreviated state code. (e.g., \"CA\", \"NY\", etc.)"
                            },
                            "code": {
                              "type": "string",
                              "description": "Zipcode. (As a string, not a number.)"
                            },
                            "country": {
                              "type": "string",
                              "description": "Country name. (e.g., \"United States\", \"Japan\", etc.)"
                            }
                          },
                          "type": "object"
                        }
                      },
                      "tags": {
                        "type": "array",
                        "description": "A list of tags applied to the person.",
                        "items": {
                          "type": "string"
                        }
                      },
                      "custom*": {
                        "type": "string",
                        "description": "You can include any of your Custom Fields in the request, these must be prefixed with \"custom\".  For example, if you have a *Closing Date* custom field, the JSON key for that field will be `customClosingDate`.  See [Custom Fields](ref:customfields-get) for more about Custom Fields."
                      }
                    },
                    "required": [],
                    "type": "object",
                    "description": "Information about the lead who triggered this event. Follow Up Boss will automatically de-duplicate people based on their phone number or email address."
                  },
                  "property": {
                    "properties": {
                      "street": {
                        "type": "string",
                        "description": "Street address. (e.g., \"3595 South Higuera St, Suite B\")"
                      },
                      "city": {
                        "type": "string",
                        "description": "City name."
                      },
                      "state": {
                        "type": "string",
                        "description": "Abbreviated state code. (e.g., \"CA\", \"NY\", etc.)"
                      },
                      "code": {
                        "type": "string",
                        "description": "Zipcode. (Only as a string, not a number. e.g., \"90210\")"
                      },
                      "mlsNumber": {
                        "type": "string",
                        "description": "MLS Number for the property."
                      },
                      "price": {
                        "type": "integer",
                        "description": "The asking price or price estimate for the property.",
                        "format": "int32"
                      },
                      "forRent": {
                        "type": "boolean",
                        "description": "Sets whether this property is for rent or not."
                      },
                      "url": {
                        "type": "string",
                        "description": "A URL for the property provided by the lead source."
                      },
                      "type": {
                        "type": "string",
                        "description": "A freeform description of property type. (e.g., \"Bungalow\" or \"Apartment\")"
                      },
                      "bedrooms": {
                        "type": "string",
                        "description": "The number of bedrooms."
                      },
                      "bathrooms": {
                        "type": "string",
                        "description": "The number of bathrooms."
                      },
                      "area": {
                        "type": "string",
                        "description": "Area of the property in square feet."
                      },
                      "lot": {
                        "type": "string",
                        "description": "Area of the lot/land in acres."
                      }
                    },
                    "required": [],
                    "type": "object",
                    "description": "Information about the property this event is related to."
                  },
                  "propertySearch": {
                    "properties": {
                      "type": {
                        "type": "string",
                        "description": "The type of property the person was searching for. (e.g., \"Residential\", \"Lot\", \"Apartment\", etc.)"
                      },
                      "neighborhood": {
                        "type": "string",
                        "description": "The neighborhood or area in which a person is searching for a property."
                      },
                      "city": {
                        "type": "string",
                        "description": "The city in which a person was searching."
                      },
                      "state": {
                        "type": "string",
                        "description": "The state in which a person was searching."
                      },
                      "code": {
                        "type": "array",
                        "description": "The zipcode(s) in which a person was searching. (This can also be sent in as just a string for one zip code.)",
                        "items": {
                          "type": "string"
                        }
                      },
                      "minPrice": {
                        "type": "integer",
                        "description": "The minimum price in which a person was searching.",
                        "format": "int32"
                      },
                      "maxPrice": {
                        "type": "integer",
                        "description": "The maximum price in which a person was searching.",
                        "format": "int32"
                      },
                      "minBedrooms": {
                        "type": "integer",
                        "description": "The minimum number of bedrooms that a person was searching for.",
                        "format": "int32"
                      },
                      "maxBedrooms": {
                        "type": "integer",
                        "description": "The maximum number of bedrooms that a person was searching for.",
                        "format": "int32"
                      },
                      "minBathrooms": {
                        "type": "number",
                        "description": "The minimum number of bathrooms that a person was searching for.",
                        "format": "float"
                      },
                      "maxBathrooms": {
                        "type": "number",
                        "description": "The maximum number of bathrooms that a person was searching for.",
                        "format": "float"
                      }
                    },
                    "required": [],
                    "type": "object",
                    "description": "If this event was an inquiry you may have information about what the person was searching for, you can submit this information using this field."
                  },
                  "campaign": {
                    "type": "object",
                    "description": "The name of the source where the lead originated. (e.g., If the lead came to your site through an organic search on `www.google.com` the source is \"Google\".)",
                    "required": [
                      "source"
                    ],
                    "properties": {
                      "source": {
                        "type": "string",
                        "description": "The source of the campaign."
                      },
                      "medium": {
                        "type": "string",
                        "description": "The medium of the campaign. (e.g., For an organic search the medium is \"organic\".)"
                      },
                      "term": {
                        "type": "string",
                        "description": "The search terms entered by the person."
                      },
                      "content": {
                        "type": "string",
                        "description": "The content of the campaign."
                      },
                      "campaign": {
                        "type": "string",
                        "description": "The name or identifier for this campaign."
                      }
                    }
                  },
                  "pageTitle": {
                    "type": "string",
                    "description": "This field is to be used with the `Viewed Page` event type and indicates the title of the page viewed. (e.g., \"Contact Us\")"
                  },
                  "pageUrl": {
                    "type": "string",
                    "description": "This field is to be used with the `Viewed Page` event type and indicates the url of the page viewed. (e.g., \"http://www.samplerealestate.com/contact-us\")"
                  },
                  "pageReferrer": {
                    "type": "string",
                    "description": "This field is to be used with the `Viewed Page` event type and indicates the referrer url where the visitor came from. (e.g., \"https://www.google.com\") (Note: If `pageReferrer` is sent in, `pageUrl` should be set as well.)"
                  },
                  "pageDuration": {
                    "type": "integer",
                    "description": "This field is to be used with the `Viewed Page` event type and indicates the duration of the visitor on the page viewed given in seconds.",
                    "format": "int32"
                  },
                  "occurredAt": {
                    "type": "string",
                    "description": "The date this event occurred. This is used to determine if the event is historical. Historical events will not trigger workflows upon creation. Any DateTime greater than 1 day will be considered historical.",
                    "format": "date"
                  }
                }
              },
              "examples": {
                "JSON Example 1": {
                  "value": {
                    "source": "Zillow",
                    "system": "Zillow",
                    "type": "Property Inquiry",
                    "message": "I am interested in 6825 Mulholland Dr, ...",
                    "description": "Move-in: 12/28/2013",
                    "person": {
                      "id": 1234,
                      "firstName": "Melissa ",
                      "lastName": "Hartman",
                      "emails": [
                        {
                          "value": "m.hartman@example.com",
                          "type": "home"
                        }
                      ],
                      "phones": [
                        {
                          "value": "(555) 555-1234",
                          "type": "home"
                        }
                      ],
                      "tags": [
                        "Lease option"
                      ],
                      "sourceUrl": "http://click.email.zillow.com/?qs=1e120cec11e3",
                      "customBirthday": "2/16/1990"
                    },
                    "property": {
                      "street": "6825 Mulholland Dr",
                      "city": "Los Angeles",
                      "state": "CA",
                      "code": "90068",
                      "mlsNumber": "14729339",
                      "price": "310000",
                      "forRent": "0",
                      "url": "http://www.zillow.com/homedetails/6825-Mulholland-Dr-Los-Angeles-CA-90068/2109065822_zpid/",
                      "type": "Residential"
                    },
                    "propertySearch": {
                      "type": "Lot",
                      "neighborhood": "Cahuenga Pass",
                      "city": "Los Angeles",
                      "state": "CA",
                      "code": "90068",
                      "minPrice": 100000,
                      "maxPrice": 500000
                    },
                    "campaign": {
                      "source": "google",
                      "medium": "organic",
                      "term": "Cahuenga Pass land",
                      "content": "",
                      "campaign": ""
                    }
                  }
                },
                "Example 2": {
                  "value": {
                    "source": "MyAwesomeWebsite.com",
                    "system": "AwesomeSiteBuilder",
                    "type": "General Inquiry",
                    "message": "Looking for a house under $500k in the East Boston area",
                    "person": {
                      "firstName": "John",
                      "lastName": "Smith",
                      "emails": [
                        {
                          "value": "john@gmail.com"
                        }
                      ],
                      "phones": [
                        {
                          "value": "555-555-5555"
                        }
                      ]
                    }
                  }
                }
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
                }
              }
            }
          },
          "201": {
            "description": "201",
            "content": {
              "text/plain": {
                "examples": {
                  "Result": {
                    "value": ""
                  }
                }
              }
            }
          },
          "204": {
            "description": "204",
            "content": {
              "text/plain": {
                "examples": {
                  "Result": {
                    "value": ""
                  }
                }
              }
            }
          },
          "404": {
            "description": "404",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
                }
              }
            }
          }
        }
      }
    }
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
