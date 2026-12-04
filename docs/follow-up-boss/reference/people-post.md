Source: https://docs.followupboss.com/reference/people-post

---
updatedAt: 2026-11-10T14:09:05.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /people

Manually add a new person.

> ❗️ Avoid sending leads through /v1/people!
>
> Do not use `POST /v1/people` to send leads into Follow Up Boss. This will only create the person and **will not** run any automations.
>
> The best way to send leads into Follow Up Boss from an IDX website, real estate portal, your custom website or any other lead source is to use event notifications ([`POST /v1/events`](https://docs.followupboss.com/reference/events-post)).
>
> Advantages of using this method include:
>
> * Avoid creating duplicates. Follow Up Boss will automatically search for an existing contact and update it.
> * Event information (inquiry, viewed property, saved property as a favorite, etc) is recorded and shown in contact history and the dashboard.
> * Agent is notified about new lead via email / text message.
> * Action plans are applied to the lead (if configured).
> * Correct agent is assigned as per the Lead Flow screen.
> * Automatically searches for social profiles.

> 🚧 Source Information Can Only Be Set on Creation
>
> The `source` and `sourceUrl` fields can only be set once on the creation of a person. This **cannot** be changed via the [PUT request](https://docs.followupboss.com/reference/people-id-put).

> 📘 Custom Fields
>
> If the account has custom fields defined, you can also set these when adding a person. You can use the [customFields endpoint](https://docs.followupboss.com/docs/custom-fields-get)  to see which custom fields are available in the current account.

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
    "/people": {
      "post": {
        "summary": "/people",
        "description": "Manually add a new person.",
        "operationId": "people-post",
        "parameters": [
          {
            "name": "deduplicate",
            "in": "query",
            "description": "By default new people will be created even if there are existing people with the same email or phone. By passing true, deduplication logic will be used and, if a person is found, a 200 response will be returned along with response data for that existing person. No changes will be made based on the payload.",
            "schema": {
              "type": "boolean",
              "default": false
            }
          }
        ],
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "createdAt": {
                    "type": "string",
                    "description": "Will set the creation time for the person, if wanting to create historical leads.",
                    "format": "date"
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
                    "description": "The stage the person is in. (e.g., \"Lead\" or \"Trash\". See [stage API endpoint](ref:stages-get) for more options.)",
                    "default": "Lead"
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
                    "description": "Whether the person has been contacted or not."
                  },
                  "price": {
                    "type": "integer",
                    "description": "The price of the property of the person's first inquiry, or the estimated sell/buy price for this person.",
                    "format": "int32"
                  },
                  "assignedTo": {
                    "type": "string",
                    "description": "Full name of the agent assigned to this person."
                  },
                  "assignedUserId": {
                    "type": "integer",
                    "description": "ID of the agent assigned to this person.",
                    "format": "int32"
                  },
                  "assignedPondId": {
                    "type": "integer",
                    "description": "ID of the pond assigned to this person.",
                    "format": "int32"
                  },
                  "assignedLenderName": {
                    "type": "string",
                    "description": "Full name of the lender assigned to this person."
                  },
                  "assignedLenderId": {
                    "type": "integer",
                    "description": "ID of the lender assigned to this person.",
                    "format": "int32"
                  },
                  "emails": {
                    "type": "array",
                    "description": "A list of email addresses associated with the person. (Specify type and value, isPrimary is not expected. The first email in the list will be the primary email address.)",
                    "items": {
                      "properties": {
                        "value": {
                          "type": "string",
                          "description": "The email address."
                        },
                        "type": {
                          "type": "string",
                          "description": "The type of email address (e.g., \"work\", \"home\")"
                        },
                        "isPrimary": {
                          "type": "boolean",
                          "description": "Sets whether the email address is the primary address.",
                          "default": false
                        }
                      },
                      "required": [
                        "value"
                      ],
                      "type": "object"
                    }
                  },
                  "phones": {
                    "type": "array",
                    "description": "A list of phone numbers associated with the person. (Specify type and value, isPrimary is not expected. The first phone in the list will be the primary phone number.)",
                    "items": {
                      "properties": {
                        "value": {
                          "type": "string",
                          "description": "The phone number. (e.g., 888-555-1234)"
                        },
                        "isPrimary": {
                          "type": "boolean",
                          "description": "Sets whether this is the primary phone number.",
                          "default": false
                        },
                        "type": {
                          "type": "string",
                          "description": "Type of number (e.g., \"mobile\", \"home\", \"fax\", etc.)"
                        }
                      },
                      "required": [
                        "value"
                      ],
                      "type": "object"
                    }
                  },
                  "addresses": {
                    "type": "array",
                    "description": "A list of addresses associated with the person. (These are the addresses where this person can be contacted, it is not the address of a property this person may be interested in selling or buying).",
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
                  "background": {
                    "type": "string",
                    "description": "Background information on the person. (Can be a multi-line string.)"
                  },
                  "collaborators": {
                    "type": "array",
                    "description": "List of user ids to set as collaborators on this person. Not including a collaborator's user id in this array will remove them as a collaborator.",
                    "items": {
                      "type": "integer",
                      "format": "int32"
                    }
                  },
                  "custom*": {
                    "type": "string",
                    "description": "You can include any of your Custom Fields in the request, these must be prefixed with \"custom\".  For example, if you have a *Closing Date* custom field, the JSON key for that field will be `customClosingDate`.  See [Custom Fields](doc:custom-fields-get) for more about Custom Fields."
                  },
                  "timeframeId": {
                    "type": "integer",
                    "description": "ID of the timeframe to move (Refer to the /timeframes endpoint for valid values of timeframeId.)",
                    "format": "int32"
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
          "400": {
            "description": "400",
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
