Source: https://docs.followupboss.com/reference/emevents-post

---
updatedAt: 2026-11-10T14:09:38.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /emEvents

Notify Follow Up Boss about marketing emails sent, opens, clicks, bounces, unsubscribes and spam reports.

Use this endpoint to send information to Follow Up Boss about marketing emails sent out from your application and related events such as opens, clicks, bounces, unsubscribes and spam reports.

Before sending email marketing events you need to create an email campaign which represents a marketing email in your system. This could be a one-off email blast or automated drip email. Use the [`POST /emCampaigns`](emcampaigns-post) endpoint to create an email campaign and save the `id` field from the response - this is Follow Up Boss ID of the email campaign. Then, use that ID in the `campaignId` field when sending email marketing events to Follow Up Boss.

The following event types are supported:

`delivered` - Email was sent out to a recipient.

`open` - Recipient opened the email.

`click` - Recipient clicked on a link in the email.

`bounced` - Email bounced, it means recipient's email server rejected the email. This is a generic bounce event, use it if your system doesn't distinguish between soft and hard bounces.

`soft-bounce` - Email bounced temporarily.

`hard-bounce` - Email bounced permanently.

`unsubscribe` - Recipient unsubscribed from further emails.

`spamreport` - Recipient reported email as spam.

`dropped` - Sending email wasn't attempted because of the previous history with recipient (bounced, unsubscribed, etc).

> 📘 User ID
>
> `userId` is an optional field that allows you to specify the ID of the user in Follow Up Boss that email was sent from.
>
> This is useful to display email correctly in Follow Up Boss including replacing [merge fields](merge-fields) with correct user name, email, etc. This field is optional and defaults to the current authenticated user (the user whose API key is being used to authenticate API request).

> 📘 Batching Events
>
> This endpoint allows sending multiple events in a batch request, which is especially useful for the `delivered` event type when you are sending out an email to a large number of recipients.
>
> You can send **up to 1000** events per API request. When sending an email to a large number of recipients, we recommend breaking down the list of recipients into batches of 1000 and sending each batch in a separate POST request to this endpoint.

> 📘 Missing Recipients
>
> Any events sent over where Follow Up Boss was unable to find an associated contact for the listed recipient will be skipped over. No event will be created in this case. All other found matches will have events created successfully.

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
    "/emEvents": {
      "post": {
        "summary": "/emEvents",
        "description": "Notify Follow Up Boss about marketing emails sent, opens, clicks, bounces, unsubscribes and spam reports.",
        "operationId": "emevents-post",
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "emEvents": {
                    "type": "array",
                    "description": "Array of email marketing events in the following format: [{\"type\": \"delivered\", \"occurred\": \"2017-04-09T16:10:59Z\", \"recipient\": \"john.smith@gmail.com\", \"personId\" : 1, \"campaignId\": 141, \"userId\": 3}, ...]",
                    "items": {
                      "properties": {
                        "type": {
                          "type": "string",
                          "description": "Type of event. Options include `delivered`, `open`, `click`, `bounced`, `soft-bounce`, `hard-bounce`, `unsubscribe`, `spamreport` and `dropped`."
                        },
                        "occurred": {
                          "type": "string",
                          "description": "Date/time of the event.",
                          "format": "date"
                        },
                        "recipient": {
                          "type": "string",
                          "description": "Email address of the recipient."
                        },
                        "personId": {
                          "type": "integer",
                          "description": "ID of the recipient.",
                          "format": "int32"
                        },
                        "campaignId": {
                          "type": "string",
                          "description": "ID of the campaign."
                        },
                        "userId": {
                          "type": "integer",
                          "description": "Follow Up Boss ID of the user that email was sent from.",
                          "format": "int32"
                        },
                        "url": {
                          "type": "string",
                          "description": "URL for the campaign."
                        }
                      },
                      "type": "object"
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
                    "value": "{\n    \"emEventIds\": [\n        193928,\n        193929,\n        ...\n    ]\n    \"recipientsNotFound\": [\n        \"email.not.in.fub@example.com\",\n        \"another.missing.email@example.com\"\n    ]\n}"
                  }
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
