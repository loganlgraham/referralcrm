Source: https://docs.followupboss.com/reference/people-id-put

---
updatedAt: 2026-11-10T14:09:07.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /people/:id

Update a person by id.

> ❗️ Tag updates will overwrite all existing tags
>
> Please note that when using the tags property, all existing tags for a person will be overwritten to use the new list of tags provided.
>
> To merge new tags with the contact's existing tag list, set the `mergeTags` query parameter in the request URL to true.

> ❗️ Phone number updates will overwrite existing phone numbers
>
> The `phones` argument will overwrite all existing phone numbers, including those associated with relationships.
>
> For example, if a contact has phone numbers of `123-456-7890` and `123-456-7891` and you want to edit the second one to `123-456-7892`, you'll need to send the first one along with the updated second number. Similarly, if you wanted to add a number you need to send that with the existing set of phone numbers.

> 🚧 Altering email addresses and phone numbers of relationships
>
> Email addresses and phone numbers associated to relationships can be edited and deleted through `/v1/people` , however you cannot alter the `relationshipId` of a given email address or phone number through `/v1/people`. This must be done through [`/v1/peopleRelationships`](https://docs.followupboss.com/reference/peoplerelationships-id-put).

> 🚧 Changing the `contacted` field
>
> Changing the `contacted` field to `true` will pause action plans.

> 📘 Custom Fields
>
> If the account has custom fields defined you can also set these when updating a person. You can use the [customFields endpoint](https://docs.followupboss.com/docs/custom-fields-get)  to see which custom fields are available in the current account.
>
> To delete a custom field value on a person, set its value to null. (e.g., `customBirthday: null`)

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
    "/people/{id}": {
      "put": {
        "summary": "/people/:id",
        "description": "Update a person by id.",
        "operationId": "people-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "ID of the person.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          },
          {
            "name": "mergeTags",
            "in": "query",
            "description": "If set to true, this will merge the tags sent in the `tags` argument with the current list of tags. By default, it overwrites the existing tags.",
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
                  "contacted": {
                    "type": "boolean",
                    "description": "Whether the person has been contacted. (**Note**: Changing the `contacted` field to `true` will pause action plans.)"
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
                    "description": "A list of email addresses associated with the person.",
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
                    "description": "A list of phone numbers associated with the person.",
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
                    "description": "A list of addresses associated with the person. (This is the address where this person can be contacted, it is not the address of a property this person may be interested in selling or buying).",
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
                    "description": "A list of tags applied to the person. **This list will overwrite any existing tags for the person.** (To merge the tags passed with any existing tags,set the `mergeTags` query parameter in your request to true.)",
                    "items": {
                      "type": "string"
                    }
                  },
                  "background": {
                    "type": "string",
                    "description": "Background information on the person. (Can be a multi-line string.)"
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
