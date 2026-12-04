Source: https://docs.followupboss.com/reference/deals-post

---
updatedAt: 2026-11-10T14:09:58.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /deals

Add a deal.

> 🚧 Deals Custom Fields
>
> Any custom fields that have been created can also have their values set via this method. For instance, if you had a custom field called `customField1`, you could pass that in as an argument with an associated value in the body parameters for the POST request.
>
> You can see how this would appear with multiple custom fields in the sample response object.

> 🚧 Empty `userIds` Argument
>
> Sending a request with an empty `userIds` argument will create a deal that no agents can see. This may be intentional, depending on your use case, but note that agents will not be able to access the deal unless their user ID is explicitly included. Admins and owners can still see all deals.

> 📘 Order Weights
>
> You can create a custom sort order by setting the `orderWeight` field. For example, if you have one option with an `orderWeight` of 10000 and another of 11000, you can create a new stage with an `orderWeight` of 10500 that would be placed between them.
>
> However, once the stage has been created, the `orderWeight` for all stages will be recalculated to enforce the new ordering with gaps of 1000. In the previous example, that means the value that was at 11000 will be moved to 12000 and the new one created at 10500 becomes 11000.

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
    "/deals": {
      "post": {
        "summary": "/deals",
        "description": "Add a deal.",
        "operationId": "deals-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "name",
                  "stageId"
                ],
                "properties": {
                  "name": {
                    "type": "string",
                    "description": "Name of the deal."
                  },
                  "stageId": {
                    "type": "integer",
                    "description": "The stage that this deal should be assigned to.",
                    "format": "int32"
                  },
                  "description": {
                    "type": "string",
                    "description": "Description of the deal."
                  },
                  "peopleIds": {
                    "type": "array",
                    "description": "A list of person ids that should be part of this deal.",
                    "items": {
                      "type": "integer",
                      "format": "int32"
                    }
                  },
                  "userIds": {
                    "type": "array",
                    "description": "A list of user ids that should be part of this deal.",
                    "items": {
                      "type": "integer",
                      "format": "int32"
                    }
                  },
                  "price": {
                    "type": "integer",
                    "description": "The price associated with this deal.",
                    "format": "int32"
                  },
                  "projectedCloseDate": {
                    "type": "string",
                    "description": "Projected close date of this deal.",
                    "format": "date"
                  },
                  "orderWeight": {
                    "type": "integer",
                    "description": "Set this value to enforce a specific sort order.",
                    "format": "int32"
                  },
                  "commissionValue": {
                    "type": "integer",
                    "description": "Commission value to assign to this deal.",
                    "format": "int32"
                  },
                  "agentCommission": {
                    "type": "integer",
                    "description": "Commission split for the agent split.",
                    "format": "int32"
                  },
                  "teamCommission": {
                    "type": "integer",
                    "description": "Commission split for the team split.",
                    "format": "int32"
                  },
                  "earnestMoneyDueDate": {
                    "type": "string",
                    "description": "Earnest Money Due Date for this deal.",
                    "format": "date"
                  },
                  "mutualAcceptanceDate": {
                    "type": "string",
                    "description": "Mutual Acceptance Date for this deal.",
                    "format": "date"
                  },
                  "dueDiligenceDate": {
                    "type": "string",
                    "description": "Due Diligence Date for this deal.",
                    "format": "date"
                  },
                  "finalWalkThroughDate": {
                    "type": "string",
                    "description": "Final Walk Through Date for this deal.",
                    "format": "date"
                  },
                  "possessionDate": {
                    "type": "string",
                    "description": "Possession Date for this deal.",
                    "format": "date"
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
                    "value": "{\n\t\"name\": \"Deal\",\n\t\"description\": \"A seller deal\",\n\t\"stageId\": 1,\n  \"projectedCloseDate\": \"2022-01-27T05:00:00.000Z\",\n  \"earnestMoneyDueDate\": \"2022-01-22T05:00:00.000Z\",\n  \"mutualAcceptanceDate\": \"2022-01-23T05:00:00.000Z\",\n  \"dueDiligenceDate\": \"2022-01-17T05:00:00.000Z\",\n  \"finalWalkThroughDate\": \"2022-01-25T05:00:00.000Z\",\n  \"possessionDate\": \"2022-01-27T05:00:00.000Z\",\n  \"price\": 30,\n  \"peopleIds\": [\n    2,\n    5,\n    6\n  ],\n  \"userIds\": [\n    208,\n    210\n  ],\n  \"customField1\": \"A sample custom field.\",\n  \"customField2\": \"2021-04-01T18:48:19Z\",\n  \"customField3\": 3,\n  \"customField4\": \"A sample dropdown selection.\",  \n  \"agentCommission\": 50,\n  \"teamCommission\": 50\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "name": {
                      "type": "string",
                      "example": "Deal"
                    },
                    "description": {
                      "type": "string",
                      "example": "A seller deal"
                    },
                    "stageId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "projectedCloseDate": {
                      "type": "string",
                      "example": "2022-01-27T05:00:00.000Z"
                    },
                    "earnestMoneyDueDate": {
                      "type": "string",
                      "example": "2022-01-22T05:00:00.000Z"
                    },
                    "mutualAcceptanceDate": {
                      "type": "string",
                      "example": "2022-01-23T05:00:00.000Z"
                    },
                    "dueDiligenceDate": {
                      "type": "string",
                      "example": "2022-01-17T05:00:00.000Z"
                    },
                    "finalWalkThroughDate": {
                      "type": "string",
                      "example": "2022-01-25T05:00:00.000Z"
                    },
                    "possessionDate": {
                      "type": "string",
                      "example": "2022-01-27T05:00:00.000Z"
                    },
                    "price": {
                      "type": "integer",
                      "example": 30,
                      "default": 0
                    },
                    "peopleIds": {
                      "type": "array",
                      "items": {
                        "type": "integer",
                        "example": 2,
                        "default": 0
                      }
                    },
                    "userIds": {
                      "type": "array",
                      "items": {
                        "type": "integer",
                        "example": 208,
                        "default": 0
                      }
                    },
                    "customField1": {
                      "type": "string",
                      "example": "A sample custom field."
                    },
                    "customField2": {
                      "type": "string",
                      "example": "2021-04-01T18:48:19Z"
                    },
                    "customField3": {
                      "type": "integer",
                      "example": 3,
                      "default": 0
                    },
                    "customField4": {
                      "type": "string",
                      "example": "A sample dropdown selection."
                    },
                    "agentCommission": {
                      "type": "integer",
                      "example": 50,
                      "default": 0
                    },
                    "teamCommission": {
                      "type": "integer",
                      "example": 50,
                      "default": 0
                    }
                  }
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
